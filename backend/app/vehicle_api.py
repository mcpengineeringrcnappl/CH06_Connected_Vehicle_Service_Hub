import logging
import os
import time
import uuid
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Header, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from .compatibility import ProtocolNegotiationError, SUPPORTED_PROTOCOL_VERSIONS, assess_compatibility
from .vehicle_adapter import MCPAdapter
from .vehicle_agent import VehicleServiceAgent
from .vehicle_domain import (DEFAULT_CLIENT_VERSIONS, IDENTITIES, LIVE_PROTOCOL_VERSION,
                             SERVER_MANIFESTS, VEHICLES, WORKSPACES, authorize)
from .vehicle_models import (AppError, CompatibilityInput, DecisionInput, FeedbackInput,
                             MaintenancePreview, VehicleRequestInput)
from .vehicle_store import Store
from .vehicle_telemetry import Telemetry

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s %(message)s")
LOGGER = logging.getLogger("vehicle.api")
BEARER = HTTPBearer(auto_error=False)


def create_app(store=None, adapter=None, agent=None):
    store = store or Store(os.environ.get("DATABASE_URL", "postgresql://vehicles:vehicles@localhost/vehicles"))
    telemetry = Telemetry()
    adapter = adapter or MCPAdapter(store, telemetry)
    agent = agent or VehicleServiceAgent(adapter)

    @asynccontextmanager
    async def lifespan(_app):
        store.initialize()
        yield
        telemetry.shutdown()

    app = FastAPI(title="Connected Vehicle Service Hub API", version="1.0.0",
                  description="Chapter 6 synthetic vehicle service sandbox. Live MCP uses the pinned official SDK protocol; compatibility fixtures are explicit and never imply wire-level downgrade.",
                  lifespan=lifespan)
    app.state.store, app.state.adapter, app.state.agent = store, adapter, agent

    def safe_error(error: AppError, request: Request):
        trace = getattr(request.state, "trace", uuid.uuid4().hex)
        LOGGER.warning("request_error category=%s status=%s trace=%s", error.category, error.status, trace)
        return JSONResponse({"error": {"category": error.category, "message": error.message,
                                        "retryable": error.retryable, "correlation_id": trace}},
                            status_code=error.status,
                            headers={"X-Correlation-ID": trace, "Cache-Control": "no-store"})

    @app.middleware("http")
    async def trace_and_write_policy(request: Request, call_next):
        request.state.trace = uuid.uuid4().hex
        if request.method not in {"GET", "HEAD", "OPTIONS"}:
            allowed = {"http://localhost:5179", "http://127.0.0.1:5179", "http://localhost:8006", "http://127.0.0.1:8006"}
            origin = request.headers.get("origin")
            if origin and origin not in allowed:
                return safe_error(AppError("permission_denied", "Unapproved browser origin.", 403), request)
            if request.headers.get("x-requested-with") != "vehicle-service-hub":
                return safe_error(AppError("permission_denied", "The vehicle-service mutation marker is required.", 403), request)
        started = time.monotonic()
        with telemetry.tracer.start_as_current_span("http.request") as span:
            context = span.get_span_context()
            if context.is_valid:
                request.state.trace = f"{context.trace_id:032x}"
            try:
                response = await call_next(request)
            except AppError as error:
                return safe_error(error, request)
            elapsed = round((time.monotonic() - started) * 1000)
            route = getattr(request.scope.get("route"), "path", "unmatched")
            span.set_attributes({"http.request.method": request.method, "http.route": route,
                                 "http.response.status_code": response.status_code})
            telemetry.record_request(route, request.method, response.status_code, elapsed)
            LOGGER.info("http_request method=%s route=%s status=%s duration_ms=%s trace=%s",
                        request.method, route, response.status_code, elapsed, request.state.trace)
            response.headers["X-Correlation-ID"] = request.state.trace
            response.headers["Cache-Control"] = "no-store"
            return response

    @app.exception_handler(AppError)
    async def app_error(request: Request, error: AppError):
        return safe_error(error, request)

    @app.exception_handler(RequestValidationError)
    async def validation_error(request: Request, _error: RequestValidationError):
        return safe_error(AppError("validation", "Check the workspace, vehicle and request contract.", 422), request)

    def principal(credentials: HTTPAuthorizationCredentials | None = Depends(BEARER)) -> str:
        token = credentials.credentials if credentials and credentials.scheme.lower() == "bearer" else None
        if token not in IDENTITIES:
            raise AppError("authentication_required", "Select a synthetic vehicle-service identity to continue.", 401)
        return token

    def identity(actor: str = Depends(principal)) -> str:
        return actor

    def write_header(value: str = Header(..., alias="X-Requested-With", description="Required mutation marker. Literal value vehicle-service-hub.")):
        return value

    @app.get("/api/v1/demo-identities", tags=["Identity"], summary="List synthetic vehicle-service identities")
    async def demo_identities():
        return {"identities": [{"token": token, **details} for token, details in IDENTITIES.items()],
                "mode": "Local synthetic picker only; not production authentication."}

    @app.get("/api/v1/session", tags=["Identity"], summary="Read the authenticated synthetic identity")
    async def session(actor: str = Depends(identity)):
        return IDENTITIES[actor]

    @app.get("/api/v1/workspaces", tags=["Vehicle context"], summary="List authorized service workspaces")
    async def workspaces(actor: str = Depends(identity)):
        return {"workspaces": [WORKSPACES[key] for key in IDENTITIES[actor]["workspaces"]]}

    @app.get("/api/v1/vehicles", tags=["Vehicle context"], summary="List synthetic vehicles in the authorized workspace")
    async def vehicles(workspace_id: str, actor: str = Depends(identity)):
        authorize(actor, workspace_id)
        return {"vehicles": [vehicle for vehicle in VEHICLES.values() if vehicle["workspace_id"] == workspace_id]}

    @app.get("/api/v1/protocol-versions", tags=["Compatibility"], summary="List versions explicitly supported by this client profile")
    async def protocol_versions(actor: str = Depends(identity)):
        return {"supported_versions": list(SUPPORTED_PROTOCOL_VERSIONS), "live_protocol_version": LIVE_PROTOCOL_VERSION,
                "note": "The live MCP transport uses the pinned SDK version. Other rows are deterministic compatibility fixtures, not negotiated sessions."}

    def report_for(server_id: str, client_versions: list[str], requested: set[str] | None = None):
        manifest = SERVER_MANIFESTS[server_id]
        required = requested if requested else set(manifest["required_capabilities"])
        try:
            report = assess_compatibility(client_versions, manifest["protocol_versions"], required,
                                          set(manifest["capabilities"]))
        except ProtocolNegotiationError as error:
            raise AppError("unsupported_protocol_version", str(error), 422) from error
        return {"server_id": server_id, "server_name": manifest["name"],
                "owner": manifest["owner"], "status": manifest["status"], "live": manifest["live"],
                "compatible": report.compatible, "selected_protocol_version": report.selected_protocol_version,
                "missing_capabilities": list(report.missing_capabilities), "reason": report.reason,
                "server_versions": manifest["protocol_versions"], "client_versions": client_versions,
                "semantic_downgrade": False, "capabilities": manifest["capabilities"]}

    @app.get("/api/v1/server-registrations", tags=["MCP"], summary="Discover registered MCP server manifests and compatibility")
    async def server_registrations(workspace_id: str, client_versions: str = ",".join(DEFAULT_CLIENT_VERSIONS),
                                   actor: str = Depends(identity)):
        authorize(actor, workspace_id)
        versions = [item.strip() for item in client_versions.split(",") if item.strip()]
        return {"servers": [report_for(server_id, versions) for server_id in SERVER_MANIFESTS]}

    @app.get("/api/v1/capabilities", tags=["MCP"], summary="Discover actual tools, resources and prompts from the live MCP server")
    async def capabilities(workspace_id: str, request: Request, actor: str = Depends(identity)):
        authorize(actor, workspace_id)
        return {"capabilities": await adapter.catalogue(actor, workspace_id, request.state.trace)}

    @app.post("/api/v1/compatibility/report", tags=["Compatibility"], summary="Assess a client/server version and capability contract")
    async def compatibility_report(body: CompatibilityInput, actor: str = Depends(identity)):
        requested = set(body.required_capabilities) if body.required_capabilities else None
        return report_for(body.server_id, body.client_versions, requested)

    @app.get("/api/v1/resources/vehicles/{vehicle_id}", tags=["MCP"], summary="Read a scoped vehicle MCP resource")
    async def vehicle_resource(vehicle_id: str, workspace_id: str, request: Request, actor: str = Depends(identity)):
        authorize(actor, workspace_id)
        return await adapter.read_resource(actor, workspace_id, vehicle_id, request.state.trace)

    @app.post("/api/v1/requests", tags=["Workflows"], summary="Run correlated vehicle diagnostics or maintenance context")
    async def create_request(body: VehicleRequestInput, request: Request,
                             idempotency_key: str = Header(min_length=8, max_length=100, alias="Idempotency-Key"),
                             actor: str = Depends(identity), _write_header: str = Depends(write_header)):
        authorize(actor, body.workspace_id)
        request_id, fresh = store.create_request(actor, body.model_dump(mode="json"), idempotency_key, request.state.trace)
        if fresh:
            try:
                result = await agent.run(actor, body.workspace_id, body.vehicle_id, body.workflow,
                                         request_id, body.question, request.state.trace)
                store.finish(actor, body.workspace_id, request_id, request.state.trace, result=result)
            except AppError as error:
                store.finish(actor, body.workspace_id, request_id, request.state.trace,
                             error={"category": error.category, "message": error.message, "retryable": error.retryable})
                raise
        return store.request(actor, body.workspace_id, request_id)

    @app.get("/api/v1/requests/{request_id}", tags=["Workflows"], summary="Read workflow result and correlated invocation history")
    async def request_detail(request_id: str, workspace_id: str, actor: str = Depends(identity)):
        return store.request(actor, workspace_id, request_id)

    @app.post("/api/v1/requests/{request_id}/maintenance-preview", tags=["Approval"], summary="Preview a maintenance booking without reserving a slot")
    async def preview(request_id: str, body: MaintenancePreview, request: Request,
                      actor: str = Depends(identity), _write_header: str = Depends(write_header)):
        authorize(actor, body.workspace_id)
        record = store.request(actor, body.workspace_id, request_id)
        if record["vehicle_id"] != body.vehicle_id:
            raise AppError("conflict", "Maintenance preview vehicle does not match the completed request.", 409)
        return store.create_preview(actor, body.workspace_id, request_id, body.slot_id,
                                    body.service_code, body.notes, request.state.trace)

    @app.post("/api/v1/approvals/{approval_id}/decision", tags=["Approval"], summary="Approve or reject an exact maintenance snapshot")
    async def decision(approval_id: str, body: DecisionInput, request: Request,
                       actor: str = Depends(identity), _write_header: str = Depends(write_header)):
        approval = store.decide(actor, approval_id, body.decision, request.state.trace)
        if body.decision == "reject":
            return {"status": "rejected", "appointment_id": None}
        return await adapter.schedule_maintenance(actor, approval["workspace_id"], approval["request_id"],
                                                  approval_id, request.state.trace)

    @app.get("/api/v1/history", tags=["History"], summary="Read actor-scoped workflow, approval, appointment and audit history")
    async def history(workspace_id: str, actor: str = Depends(identity)):
        return store.history(actor, workspace_id)

    @app.post("/api/v1/requests/{request_id}/feedback", tags=["Feedback"], summary="Rate a workflow result or flag an unsafe output")
    async def feedback(request_id: str, body: FeedbackInput, actor: str = Depends(identity), _write_header: str = Depends(write_header)):
        if body.rating != "helpful" and not body.reason.strip():
            raise AppError("validation", "A reason is required for incorrect or unsafe feedback.", 422)
        store.feedback(request_id, actor, body.workspace_id, body.rating, body.reason)
        return {"status": "recorded"}

    @app.get("/api/v1/admin/capabilities", tags=["Administration"], summary="Read workspace MCP capability policy")
    async def admin_capabilities(workspace_id: str, actor: str = Depends(identity)):
        if actor != "demo-admin":
            raise AppError("permission_denied", "Capability administration requires the synthetic administrator.", 403)
        authorize(actor, workspace_id)
        return {"capabilities": [{"name": name, "enabled": enabled}
                                  for name, enabled in store.capabilities(workspace_id, True).items()]}

    @app.patch("/api/v1/admin/capabilities/{capability_id}", tags=["Administration"], summary="Enable or disable an MCP capability in a workspace")
    async def set_capability(capability_id: str, workspace_id: str, enabled: bool, request: Request,
                             actor: str = Depends(identity), _write_header: str = Depends(write_header)):
        authorize(actor, workspace_id)
        store.set_capability(workspace_id, capability_id, enabled, actor, request.state.trace)
        return {"status": "updated"}

    @app.get("/api/v1/health", tags=["Operations"], summary="Check PostgreSQL readiness and live MCP protocol metadata")
    async def health():
        store.ready()
        return {"status": "ready", "database_engine": "PostgreSQL", "protocol_version": LIVE_PROTOCOL_VERSION,
                "mcp_sdk": "2.3.0", "orchestration": "LangChain + LangGraph", "mode": "synthetic-local-demo"}

    @app.get("/api/v1/telemetry", tags=["Operations"], summary="Read local OpenTelemetry counters as an administrator")
    async def metrics(actor: str = Depends(identity)):
        if actor != "demo-admin":
            raise AppError("permission_denied", "Telemetry inspection requires the synthetic administrator.", 403)
        return telemetry.snapshot()

    return app


app = create_app()
