# Connected Vehicle Service Hub Architecture

```mermaid
flowchart LR
  U[Owner / advisor / integration engineer] --> UI[React vehicle workbench]
  UI --> API[FastAPI host / BFF]
  API --> AUTH[Identity and workspace policy]
  API --> REG[Registered server manifests]
  REG --> COMP[Version + required capability evaluator]
  COMP --> UI
  API --> GRAPH[Fixed LangGraph workflow]
  GRAPH --> LC[LangChain tools and evidence Documents]
  LC --> MCP[Official MCP SDK client]
  MCP --> SERVER[Connected Vehicle MCP server]
  SERVER --> DOMAIN[Vehicle, ECU, bulletin and calendar fixtures]
  API --> DB[(PostgreSQL requests, invocations, approvals and audit)]
  SERVER --> DB
  GRAPH --> OUT[Evidence + selected live protocol + correlation]
  OUT --> UI
  UI --> PREVIEW[Advisor-bound booking preview]
  PREVIEW --> DECISION[Approve or reject exact snapshot]
  DECISION --> WRITE[Local schedule_maintenance MCP tool]
```

The backend separates HTTP routes, compatibility evaluation, MCP session/client, vehicle domain and PostgreSQL persistence. Compatibility manifests are deterministic fixtures. They report the newest shared declared version and required capability gaps; no shared version or unknown declaration does not fall back silently. The live client/server pair separately initializes through the official SDK pinned to protocol `2026-07-28`.

The LangGraph host invokes read-only diagnostic, bulletin and optional maintenance-window tools. It cannot invoke `schedule_maintenance` during context gathering. Booking requires an advisor/admin snapshot bound to the completed request and vehicle; the side-effecting tool creates one local synthetic appointment only.

API correlation IDs, workflow request IDs and MCP JSON-RPC IDs remain distinct and are stored with invocation records. Vehicle/ECU fixtures are synthetic. Diagnostics are not safety decisions or repair instructions. Production requires verified identity, OEM and dealer integration review, customer-data governance, retention, recovery, load/SLO validation and operational qualification.
