# Connected Vehicle Service Hub

Chapter 6 implementation from the MCP Engineering PRDs. This synthetic automotive workbench demonstrates explicit protocol-version negotiation, capability discovery, compatibility reporting, scoped ECU diagnostics and advisor-approved local maintenance scheduling.

> Synthetic vehicle identifiers, ECU records, service bulletins and appointment windows only. Diagnostic context is not a safety determination, repair instruction or roadworthiness decision. No OEM system is contacted and no real service appointment is booked. Do not enter real VINs or customer data.

## Run with Docker Compose

Prerequisites: Docker Engine/Desktop with Compose v2 and network access for the initial image build. Create a private password once:

```bash
python3 -c 'import os,secrets; fd=os.open(".env", os.O_WRONLY|os.O_CREAT|os.O_EXCL, 0o600); f=os.fdopen(fd,"w"); f.write("POSTGRES_PASSWORD="+secrets.token_urlsafe(32)+"\nVEHICLE_SUBNET=10.253.49.0/24\n"); f.close()'
docker compose up --build -d
docker compose ps
```

Keep the ignored `.env` for later starts; the command refuses to overwrite an existing credentials file. PostgreSQL persists in the `vehicle-data` volume. All published services bind to loopback.

| Surface | URL |
|---|---|
| Vehicle service workbench | <http://localhost:5179> |
| Compatibility desk | <http://localhost:5179/compatibility> |
| API Explorer | <http://localhost:5179/api> |
| Swagger UI | <http://localhost:5179/docs> or <http://localhost:8006/docs> |
| OpenAPI JSON | <http://localhost:5179/openapi.json> |
| Backend readiness | <http://localhost:8006/api/v1/health> |

Demo identities are `demo-owner`, `demo-advisor`, `demo-integrator` and `demo-admin`. These public local fixtures are not production authentication.

```bash
docker compose logs --tail=80 backend
docker compose stop       # keeps .env and PostgreSQL volume
docker compose up -d      # resumes the same project
```

## Try the workflow

1. Select a service workspace and vehicle, then run diagnostics or maintenance context.
2. Inspect ECU diagnostic evidence, bulletin provenance, MCP invocation records and distinct request/trace identifiers.
3. Open **Compatibility** and compare current, dated and legacy client profiles with registered server manifests. Inspect both protocol overlap and missing capabilities.
4. Open **Live capabilities** to see tools, a resource and a prompt discovered through the initialized official MCP SDK session.
5. As a service advisor, run the maintenance workflow, preview an exact slot/service snapshot, and approve or reject it. Approval creates only a local synthetic appointment.
6. Inspect history, API Explorer, Swagger and the seven-question Knowledge Base topics.

## Compatibility boundary

The live local MCP client/server pair is pinned to protocol `2026-07-28` and the official Python SDK `2.3.0`. The other server rows are deterministic compatibility-manifest fixtures. A report selects the newest explicitly shared version, reports missing required capabilities, refuses unknown version declarations and never silently changes operation semantics. Fixture reports are not simulated handshakes or a formal conformance claim.

## Implemented stack

| Technology | Role |
|---|---|
| Python 3.13, FastAPI, Pydantic | Typed API, validation and generated OpenAPI/Swagger |
| Official MCP Python SDK 2.3.0 | Live negotiated stdio session, discovery and tool/resource/prompt operations |
| Compatibility evaluator | Explicit version intersection and required-capability reporting |
| LangChain 1.x, LangGraph 1.x | Fixed, evidence-first diagnostics and maintenance-context workflow |
| PostgreSQL 17, Psycopg 3 | Requests, invocations, approval snapshots, appointments and audit |
| OpenTelemetry SDK | Local HTTP/MCP spans, counters and latency; external export disabled |
| React 19, TypeScript, React Router, Vite, Lucide | Vehicle workbench, compatibility desk and learning UI |
| pytest, Vitest, Playwright | Compatibility, domain, API, MCP protocol, UI and browser tests |
| Docker Compose, nginx | Isolated PostgreSQL, backend and static frontend |

Dependencies are pinned in [backend/requirements.lock](backend/requirements.lock) and [frontend/package-lock.json](frontend/package-lock.json). No external language model or telemetry exporter is used.

## API and MCP

See [docs/API.md](docs/API.md) for UI-facing routes, [docs/architecture.md](docs/architecture.md) for the trust and version boundaries, and [docs/screenshots/index.md](docs/screenshots/index.md) for captures. The compatibility endpoint compares declarations; the actual current-version MCP session is managed by the official SDK.

## Tests

```bash
docker compose exec -T backend python -m pytest -q -p no:cacheprovider
cd frontend
npm ci
npm test
npm run build
npx playwright install chromium   # only if Playwright's browser is absent
npm run test:e2e
npm run screenshots              # requires the running Compose app
```

## Working screenshots

The [screenshot index](docs/screenshots/index.md) links 16 desktop/mobile captures from the working Compose app, including compatibility profiles, live discovery, diagnostics and an approval preview.

- [Vehicle service desk](docs/screenshots/01-vehicle-dashboard.png)
- [Diagnostic evidence](docs/screenshots/02-diagnostic-result.png)
- [Compatibility matrix](docs/screenshots/03-compatibility-desk.png)
- [Legacy profile report](docs/screenshots/04-legacy-profile.png)
- [Live MCP capabilities](docs/screenshots/05-live-capabilities.png)
- [Protocol version learning topic](docs/screenshots/06-protocol-versions.png)
- [Check My Understanding](docs/screenshots/10-check-understanding.png)
- [API Explorer](docs/screenshots/11-api-explorer.png)
- [Swagger UI](docs/screenshots/12-swagger.png)
- [Maintenance approval preview](docs/screenshots/15-maintenance-preview.png)
- [Mobile layout](docs/screenshots/16-vehicle-mobile.png)

## Scope and limits

This folder implements Chapter 6 only. Chapters 1–5 have separate implementations; Chapters 7–45 remain pending individual projects. Compatibility rows other than the live local server are fixtures, not remote peer sessions. Production identity, OEM integration, vehicle safety validation, customer-data governance, appointment-system integration, retention/recovery, external telemetry, load/SLO validation and formal conformance remain out of scope.
