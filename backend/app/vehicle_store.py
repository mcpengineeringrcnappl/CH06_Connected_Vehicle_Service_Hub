import hashlib
import json
import uuid
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone

import psycopg
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

from .vehicle_domain import CAPABILITY_NAMES, IDENTITIES, SERVER_MANIFESTS, WORKSPACES, authorize
from .vehicle_models import AppError


def now():
    return datetime.now(timezone.utc)


def fingerprint(value: dict) -> str:
    return hashlib.sha256(json.dumps(value, sort_keys=True).encode()).hexdigest()


class Store:
    def __init__(self, dsn: str):
        self.dsn = dsn

    @contextmanager
    def connect(self):
        with psycopg.connect(self.dsn, row_factory=dict_row, connect_timeout=5) as db:
            yield db

    def ready(self):
        with self.connect() as db:
            db.execute("SELECT 1")

    def initialize(self):
        with self.connect() as db:
            db.execute("""
                CREATE TABLE IF NOT EXISTS vehicle_requests (
                    id TEXT PRIMARY KEY, actor TEXT NOT NULL, workspace_id TEXT NOT NULL,
                    vehicle_id TEXT NOT NULL, workflow TEXT NOT NULL, status TEXT NOT NULL,
                    payload JSONB NOT NULL, result JSONB, error JSONB, payload_hash TEXT NOT NULL,
                    idempotency_key TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL,
                    correlation_id TEXT NOT NULL, UNIQUE(actor, workspace_id, idempotency_key)
                );
                CREATE TABLE IF NOT EXISTS vehicle_invocations (
                    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                    request_id TEXT NOT NULL REFERENCES vehicle_requests(id), actor TEXT NOT NULL,
                    workspace_id TEXT NOT NULL, rpc_id TEXT NOT NULL, method TEXT NOT NULL,
                    outcome TEXT NOT NULL, duration_ms INTEGER NOT NULL, protocol TEXT NOT NULL,
                    correlation_id TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS vehicle_audit (
                    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, actor TEXT NOT NULL,
                    workspace_id TEXT NOT NULL, action TEXT NOT NULL, resource TEXT NOT NULL,
                    outcome TEXT NOT NULL, correlation_id TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL
                );
                CREATE TABLE IF NOT EXISTS vehicle_capability_policy (
                    workspace_id TEXT NOT NULL, capability TEXT NOT NULL, enabled BOOLEAN NOT NULL,
                    PRIMARY KEY(workspace_id, capability)
                );
                CREATE TABLE IF NOT EXISTS vehicle_approvals (
                    id TEXT PRIMARY KEY, request_id TEXT NOT NULL REFERENCES vehicle_requests(id),
                    actor TEXT NOT NULL, workspace_id TEXT NOT NULL, snapshot JSONB NOT NULL,
                    snapshot_hash TEXT NOT NULL, status TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL,
                    expires_at TIMESTAMPTZ NOT NULL
                );
                CREATE TABLE IF NOT EXISTS vehicle_appointments (
                    id TEXT PRIMARY KEY, approval_id TEXT NOT NULL UNIQUE REFERENCES vehicle_approvals(id),
                    request_id TEXT NOT NULL, actor TEXT NOT NULL, workspace_id TEXT NOT NULL,
                    vehicle_id TEXT NOT NULL, slot_id TEXT NOT NULL, service_code TEXT NOT NULL,
                    status TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL, correlation_id TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS vehicle_feedback (
                    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                    request_id TEXT NOT NULL REFERENCES vehicle_requests(id), actor TEXT NOT NULL,
                    rating TEXT NOT NULL, reason TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL
                );
            """)
            with db.cursor() as cursor:
                cursor.executemany(
                    "INSERT INTO vehicle_capability_policy(workspace_id,capability,enabled) VALUES(%s,%s,TRUE) ON CONFLICT DO NOTHING",
                    [(workspace, capability) for workspace in WORKSPACES for capability in CAPABILITY_NAMES],
                )

    def guard(self, actor: str, workspace_id: str, capability: str | None = None):
        authorize(actor, workspace_id)
        if capability:
            with self.connect() as db:
                row = db.execute("SELECT enabled FROM vehicle_capability_policy WHERE workspace_id=%s AND capability=%s",
                                 (workspace_id, capability)).fetchone()
            if not row or not row["enabled"]:
                raise AppError("capability_disabled", "This capability is disabled by workspace policy.", 409)

    def audit(self, db, actor: str, workspace: str, action: str, resource: str,
              outcome: str, trace: str):
        db.execute("INSERT INTO vehicle_audit(actor,workspace_id,action,resource,outcome,correlation_id,created_at) VALUES(%s,%s,%s,%s,%s,%s,%s)",
                   (actor, workspace, action, resource, outcome, trace, now()))

    def create_request(self, actor: str, payload: dict, key: str, trace: str) -> tuple[str, bool]:
        workspace = payload["workspace_id"]
        authorize(actor, workspace)
        digest = fingerprint(payload)
        with self.connect() as db:
            old = db.execute("SELECT id,payload_hash,status FROM vehicle_requests WHERE actor=%s AND workspace_id=%s AND idempotency_key=%s",
                             (actor, workspace, key)).fetchone()
            if old:
                if old["payload_hash"] != digest:
                    raise AppError("conflict", "Idempotency key is bound to different vehicle workflow input.", 409)
                if old["status"] == "processing":
                    raise AppError("conflict", "The matching vehicle request is processing; inspect history before retrying.", 409)
                return old["id"], False
            request_id = uuid.uuid4().hex
            db.execute("INSERT INTO vehicle_requests(id,actor,workspace_id,vehicle_id,workflow,status,payload,payload_hash,idempotency_key,created_at,correlation_id) VALUES(%s,%s,%s,%s,%s,'processing',%s,%s,%s,%s,%s)",
                       (request_id, actor, workspace, payload["vehicle_id"], payload["workflow"], Jsonb(payload), digest, key, now(), trace))
        return request_id, True

    def finish(self, actor: str, workspace: str, request_id: str, trace: str, result=None, error=None):
        status = "failed" if error else "completed"
        with self.connect() as db:
            db.execute("UPDATE vehicle_requests SET status=%s,result=%s,error=%s WHERE id=%s AND actor=%s AND workspace_id=%s",
                       (status, Jsonb(result) if result is not None else None, Jsonb(error) if error else None, request_id, actor, workspace))
            self.audit(db, actor, workspace, "vehicle_workflow", request_id, status, trace)

    def request(self, actor: str, workspace: str, request_id: str) -> dict:
        self.guard(actor, workspace)
        with self.connect() as db:
            row = db.execute("SELECT id,actor,workspace_id,vehicle_id,workflow,status,result,error,created_at,correlation_id FROM vehicle_requests WHERE id=%s AND actor=%s AND workspace_id=%s",
                             (request_id, actor, workspace)).fetchone()
            if not row:
                raise AppError("not_found", "Vehicle request is not available in this workspace.", 404)
            row["invocations"] = list(db.execute("SELECT rpc_id,method,outcome,duration_ms,protocol,correlation_id FROM vehicle_invocations WHERE request_id=%s AND actor=%s AND workspace_id=%s ORDER BY id",
                                                   (request_id, actor, workspace)))
            return row

    def record_invocation(self, request_id: str, actor: str, workspace: str, rpc_id: str,
                          method: str, outcome: str, duration: int, protocol: str, trace: str):
        with self.connect() as db:
            db.execute("INSERT INTO vehicle_invocations(request_id,actor,workspace_id,rpc_id,method,outcome,duration_ms,protocol,correlation_id) VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s)",
                       (request_id, actor, workspace, rpc_id, method, outcome, duration, protocol, trace))

    def create_preview(self, actor: str, workspace: str, request_id: str, slot_id: str,
                       service_code: str, notes: str, trace: str) -> dict:
        self.guard(actor, workspace, "schedule_maintenance")
        if slot_id not in {"WIN-0900", "WIN-1330"} or service_code not in {"BATTERY_HEALTH_CHECK", "DIAGNOSTIC_INSPECTION"}:
            raise AppError("validation", "Select a registered synthetic service window and service code.", 422)
        if IDENTITIES[actor]["role"] not in {"service advisor", "administrator"}:
            raise AppError("permission_denied", "Only a service advisor or administrator can propose maintenance scheduling.", 403)
        record = self.request(actor, workspace, request_id)
        if record["status"] != "completed" or record["workflow"] != "maintenance":
            raise AppError("conflict", "Only a completed maintenance workflow can be previewed.", 409)
        snapshot = {"workspace_id": workspace, "vehicle_id": record["vehicle_id"], "slot_id": slot_id,
                    "service_code": service_code, "notes": notes, "request_id": request_id}
        approval_id = uuid.uuid4().hex
        created = now()
        expires = created + timedelta(minutes=10)
        with self.connect() as db:
            db.execute("INSERT INTO vehicle_approvals(id,request_id,actor,workspace_id,snapshot,snapshot_hash,status,created_at,expires_at) VALUES(%s,%s,%s,%s,%s,%s,'pending',%s,%s)",
                       (approval_id, request_id, actor, workspace, Jsonb(snapshot), fingerprint(snapshot), created, expires))
            self.audit(db, actor, workspace, "preview_maintenance", approval_id, "pending", trace)
        return {"id": approval_id, "request_id": request_id, "actor": actor, "workspace_id": workspace,
                "snapshot": snapshot, "status": "pending", "created_at": created, "expires_at": expires,
                "explanation": "Preview only. No service appointment has been scheduled."}

    def decide(self, actor: str, approval_id: str, decision: str, trace: str) -> dict:
        with self.connect() as db:
            row = db.execute("SELECT * FROM vehicle_approvals WHERE id=%s AND actor=%s FOR UPDATE", (approval_id, actor)).fetchone()
            if not row:
                raise AppError("not_found", "Maintenance approval is unavailable to this identity.", 404)
            authorize(actor, row["workspace_id"])
            target = "approved" if decision == "approve" else "rejected"
            if row["status"] == target or row["status"] == "executed" and target == "approved":
                return row
            if row["status"] != "pending":
                raise AppError("conflict", "This maintenance approval already has a different decision.", 409)
            if row["expires_at"] <= now():
                raise AppError("approval_expired", "Maintenance preview expired; create a fresh preview.", 409)
            db.execute("UPDATE vehicle_approvals SET status=%s WHERE id=%s", (target, approval_id))
            self.audit(db, actor, row["workspace_id"], "maintenance_decision", approval_id, target, trace)
            return {**row, "status": target}

    def execute_approved(self, actor: str, workspace: str, approval_id: str, trace: str) -> dict:
        self.guard(actor, workspace, "schedule_maintenance")
        if IDENTITIES[actor]["role"] not in {"service advisor", "administrator"}:
            raise AppError("permission_denied", "Maintenance scheduling requires a service advisor approval.", 403)
        with self.connect() as db:
            approval = db.execute("SELECT * FROM vehicle_approvals WHERE id=%s AND actor=%s AND workspace_id=%s FOR UPDATE",
                                  (approval_id, actor, workspace)).fetchone()
            if not approval or approval["status"] not in {"approved", "executed"}:
                raise AppError("approval_required", "An authorized maintenance preview and approval are required.", 403)
            existing = db.execute("SELECT id FROM vehicle_appointments WHERE approval_id=%s", (approval_id,)).fetchone()
            if existing:
                return {"appointment_id": existing["id"], "status": "scheduled", "duplicate_protected": True}
            if approval["expires_at"] <= now():
                raise AppError("approval_expired", "Maintenance approval expired before execution.", 409)
            body = approval["snapshot"]
            appointment_id = f"APT-{uuid.uuid4().hex[:10].upper()}"
            db.execute("INSERT INTO vehicle_appointments(id,approval_id,request_id,actor,workspace_id,vehicle_id,slot_id,service_code,status,created_at,correlation_id) VALUES(%s,%s,%s,%s,%s,%s,%s,%s,'scheduled',%s,%s)",
                       (appointment_id, approval_id, approval["request_id"], actor, workspace, body["vehicle_id"], body["slot_id"], body["service_code"], now(), trace))
            db.execute("UPDATE vehicle_approvals SET status='executed' WHERE id=%s", (approval_id,))
            self.audit(db, actor, workspace, "schedule_maintenance", appointment_id, "scheduled", trace)
            return {"appointment_id": appointment_id, "status": "scheduled", "duplicate_protected": False}

    def history(self, actor: str, workspace: str) -> dict:
        self.guard(actor, workspace)
        with self.connect() as db:
            requests = list(db.execute("SELECT id,vehicle_id,workflow,status,created_at,correlation_id FROM vehicle_requests WHERE actor=%s AND workspace_id=%s ORDER BY created_at DESC LIMIT 50", (actor, workspace)))
            approvals = list(db.execute("SELECT id,request_id,status,created_at,expires_at,snapshot FROM vehicle_approvals WHERE actor=%s AND workspace_id=%s ORDER BY created_at DESC LIMIT 50", (actor, workspace)))
            appointments = list(db.execute("SELECT id,vehicle_id,slot_id,service_code,status,created_at,correlation_id FROM vehicle_appointments WHERE actor=%s AND workspace_id=%s ORDER BY created_at DESC LIMIT 50", (actor, workspace)))
            audit = list(db.execute("SELECT action,resource,outcome,correlation_id,created_at FROM vehicle_audit WHERE actor=%s AND workspace_id=%s ORDER BY id DESC LIMIT 50", (actor, workspace)))
        return {"requests": requests, "approvals": approvals, "appointments": appointments, "audit": audit}

    def feedback(self, request_id: str, actor: str, workspace: str, rating: str, reason: str):
        self.request(actor, workspace, request_id)
        with self.connect() as db:
            db.execute("INSERT INTO vehicle_feedback(request_id,actor,rating,reason,created_at) VALUES(%s,%s,%s,%s,%s)",
                       (request_id, actor, rating, reason, now()))

    def capabilities(self, workspace: str, include_disabled: bool = False) -> dict[str, bool]:
        with self.connect() as db:
            rows = db.execute("SELECT capability,enabled FROM vehicle_capability_policy WHERE workspace_id=%s", (workspace,))
            result = {row["capability"]: row["enabled"] for row in rows}
        return result if include_disabled else {key: value for key, value in result.items() if value}

    def set_capability(self, workspace: str, capability: str, enabled: bool, actor: str, trace: str):
        if actor != "demo-admin":
            raise AppError("permission_denied", "Capability administration requires the synthetic administrator.", 403)
        if capability not in CAPABILITY_NAMES:
            raise AppError("not_found", "Vehicle capability is not registered.", 404)
        with self.connect() as db:
            db.execute("UPDATE vehicle_capability_policy SET enabled=%s WHERE workspace_id=%s AND capability=%s", (enabled, workspace, capability))
            self.audit(db, actor, workspace, "capability_policy", capability, "enabled" if enabled else "disabled", trace)
