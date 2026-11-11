# Connected Vehicle Service Hub API

The live FastAPI contract is available in the [API Explorer](http://localhost:5179/api), [Swagger UI](http://localhost:5179/docs) and [OpenAPI JSON](http://localhost:5179/openapi.json). The direct backend is at `http://localhost:8006`.

Protected endpoints require `Authorization: Bearer <demo-token>`. Tokens are `demo-owner`, `demo-advisor`, `demo-integrator` and `demo-admin`; they are local fixtures, not production authentication. Mutations also require `X-Requested-With: vehicle-service-hub`. Vehicle workflow creation requires an `Idempotency-Key`.

## HTTP operations

| Method | Path | Purpose | Access |
|---|---|---|---|
| GET | `/api/v1/health` | PostgreSQL readiness and live protocol metadata | Local health |
| GET | `/api/v1/demo-identities` | List synthetic identities and workspaces | Public local demo |
| GET | `/api/v1/session` | Resolve bearer identity | Authenticated |
| GET | `/api/v1/workspaces` | List authorized service workspaces | Authenticated |
| GET | `/api/v1/vehicles?workspace_id=...` | List synthetic vehicles in authorized workspace | Authenticated, scoped |
| GET | `/api/v1/protocol-versions` | List known versions and live pinned baseline | Authenticated |
| GET | `/api/v1/server-registrations?workspace_id=...&client_versions=...` | Discover manifests and compare version/capability declarations | Authenticated, scoped |
| POST | `/api/v1/compatibility/report` | Assess one client/server contract pair | Authenticated |
| GET | `/api/v1/capabilities?workspace_id=...` | Discover actual live MCP tools, resource and prompt | Authenticated, live SDK session |
| GET | `/api/v1/resources/vehicles/{vehicle_id}?workspace_id=...` | Read a scoped MCP vehicle resource | Authenticated, scoped |
| POST | `/api/v1/requests` | Run diagnostics or maintenance context workflow | Authenticated, scoped, idempotency key |
| GET | `/api/v1/requests/{request_id}?workspace_id=...` | Read result and correlated invocation records | Request owner/workspace |
| POST | `/api/v1/requests/{request_id}/maintenance-preview` | Preview a fixture slot and service code | Advisor/admin, exact request vehicle |
| POST | `/api/v1/approvals/{approval_id}/decision` | Approve/reject the exact snapshot | Snapshot actor/workspace |
| GET | `/api/v1/history?workspace_id=...` | Read requests, approvals, appointments and audit | Authenticated, scoped |
| POST | `/api/v1/requests/{request_id}/feedback` | Record helpful, incorrect or unsafe feedback | Request owner/workspace |
| GET | `/api/v1/admin/capabilities?workspace_id=...` | Inspect workspace capability policy | Synthetic administrator |
| PATCH | `/api/v1/admin/capabilities/{capability_id}?workspace_id=...&enabled=...` | Enable/disable a registered capability | Synthetic administrator |
| GET | `/api/v1/telemetry` | Read local HTTP/MCP counters | Synthetic administrator |

## Compatibility report

`POST /api/v1/compatibility/report` accepts a server registration ID, a non-empty list of client-supported protocol versions and optional required capability names:

```json
{
  "server_id": "oem-diagnostics-v2",
  "client_versions": ["2025-11-25", "2026-07-28"],
  "required_capabilities": ["diagnostics_lookup", "vehicle_record"]
}
```

The report selects the newest explicitly shared known version, lists capability gaps, or returns `compatible: false` when no version overlaps. Unknown declarations fail with a stable `unsupported_protocol_version` error. `semantic_downgrade` is always false. These registry fixtures are not live peer sessions; only `/api/v1/capabilities` initializes and discovers the local MCP server through the official SDK.

## Maintenance approval

`POST /api/v1/requests` accepts `workspace_id`, `vehicle_id`, `workflow` (`diagnostics` or `maintenance`) and an optional question. Reusing an idempotency key with changed input returns a conflict.

`POST /api/v1/requests/{request_id}/maintenance-preview` binds a registered slot and service code to the completed maintenance workflow, actor and workspace in an expiring snapshot. The route verifies the body vehicle matches the request. A preview does not reserve anything.

`POST /api/v1/approvals/{approval_id}/decision` accepts `{ "decision": "approve" }` or `{ "decision": "reject" }`. Approval invokes the side-effecting MCP `schedule_maintenance` tool. It creates one local synthetic appointment with duplicate protection; no dealer or OEM system is contacted.

## Live MCP capabilities

| Name | Type | Access | Behavior |
|---|---|---|---|
| `diagnostics_lookup` | Tool | Read-only | Read a workspace-scoped synthetic ECU diagnostic |
| `maintenance_windows` | Tool | Read-only | List fixture slots; does not reserve a slot |
| `service_bulletins` | Tool | Read-only | Retrieve synthetic vehicle bulletins |
| `schedule_maintenance` | Tool | Side-effecting, approval-gated | Create one local synthetic appointment |
| `vehicle://{workspace_id}/vehicles/{vehicle_id}` | Resource | Read-only | Return scoped vehicle and diagnostic summary |
| `diagnostic_workflow` | Prompt | Reviewed template | Guide bounded evidence-first diagnostic context |

Errors use `{ "error": { "category", "message", "retryable", "correlation_id" } }`. Credentials, raw stack traces and hidden prompts are never returned.
