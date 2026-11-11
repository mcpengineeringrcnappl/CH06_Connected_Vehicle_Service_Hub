import argparse
import json
import os

from mcp.server import MCPServer
from mcp.server.mcpserver.exceptions import ResourceError, ToolError
from mcp.types import ToolAnnotations
from pydantic import JsonValue

from .vehicle_domain import CAPABILITY_NAMES, VehicleDomain
from .vehicle_models import AppError
from .vehicle_store import Store

READ_ONLY = ToolAnnotations(read_only_hint=True, destructive_hint=False, idempotent_hint=True, open_world_hint=False)
WRITE = ToolAnnotations(read_only_hint=False, destructive_hint=False, idempotent_hint=True, open_world_hint=False)


def build_server(domain: VehicleDomain):
    server = MCPServer("Connected Vehicle Service Hub", version="1.0.0",
                       instructions="Synthetic vehicle data only. Diagnostic context is not safety advice. Maintenance scheduling requires a separately approved snapshot.")

    def safe_call(function, *args):
        try:
            return function(*args)
        except AppError as error:
            raise ToolError(json.dumps({"category": error.category, "message": error.message,
                                        "status": error.status, "retryable": error.retryable})) from error

    @server.tool(annotations=READ_ONLY, structured_output=True)
    def diagnostics_lookup(vehicle_id: str) -> dict[str, JsonValue]:
        """Read a workspace-scoped synthetic ECU diagnostic snapshot and provenance."""
        return safe_call(domain.diagnostics, vehicle_id)

    @server.tool(annotations=READ_ONLY, structured_output=True)
    def maintenance_windows(vehicle_id: str) -> dict[str, JsonValue]:
        """List synthetic maintenance windows; this does not reserve a slot."""
        return safe_call(domain.windows, vehicle_id)

    @server.tool(annotations=READ_ONLY, structured_output=True)
    def service_bulletins(vehicle_id: str) -> dict[str, JsonValue]:
        """Retrieve synthetic service bulletins for an authorized vehicle."""
        return safe_call(domain.bulletins, vehicle_id)

    @server.tool(annotations=WRITE, structured_output=True)
    def schedule_maintenance(approval_id: str) -> dict[str, JsonValue]:
        """Schedule a local synthetic appointment from an advisor-approved snapshot."""
        try:
            return domain.store.execute_approved(domain.actor, domain.workspace_id, approval_id, domain.trace)
        except AppError as error:
            raise ToolError(json.dumps({"category": error.category, "message": error.message,
                                        "status": error.status, "retryable": error.retryable})) from error

    @server.resource("vehicle://{workspace_id}/vehicles/{vehicle_id}", name="vehicle_record", mime_type="application/json")
    def vehicle_resource(workspace_id: str, vehicle_id: str) -> str:
        try:
            if workspace_id != domain.workspace_id:
                raise AppError("permission_denied", "Resource workspace does not match the authorized session.", 403)
            return json.dumps(domain.vehicle(vehicle_id), default=str)
        except AppError as error:
            raise ResourceError(error.message) from error

    @server.prompt(name="diagnostic_workflow")
    def diagnostic_workflow(vehicle_id: str) -> str:
        """Return the reviewed vehicle diagnostic workflow template, version 1.0."""
        domain.store.guard(domain.actor, domain.workspace_id, "diagnostics_lookup")
        return ("Diagnostic workflow v1.0. Use only scoped synthetic ECU evidence and cite source freshness. "
                "Do not infer roadworthiness, prescribe repair, or book service without explicit advisor approval. "
                f"Synthetic vehicle: {vehicle_id}.")

    if len(CAPABILITY_NAMES) != 6:
        raise RuntimeError("Vehicle MCP registry does not match the server declarations")
    return server


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--actor", choices=["demo-owner", "demo-advisor", "demo-integrator", "demo-admin"], required=True)
    parser.add_argument("--workspace", choices=["dealer-north", "dealer-west"], required=True)
    parser.add_argument("--trace", required=True)
    args = parser.parse_args()
    domain = VehicleDomain(Store(os.environ["DATABASE_URL"]), args.actor, args.workspace, args.trace)
    build_server(domain).run(transport="stdio")


if __name__ == "__main__":
    main()
