from fastapi.testclient import TestClient

from app.vehicle_api import create_app


class FakeStore:
    def initialize(self):
        pass

    def ready(self):
        pass


class FakeAdapter:
    async def catalogue(self, actor, workspace, trace):
        return [{"id": "diagnostics_lookup", "name": "diagnostics_lookup", "kind": "tool"}]


class FakeAgent:
    pass


def client():
    return TestClient(create_app(store=FakeStore(), adapter=FakeAdapter(), agent=FakeAgent()))


def headers(token="demo-integrator"):
    return {"Authorization": f"Bearer {token}", "X-Requested-With": "vehicle-service-hub"}


def test_compatibility_report_distinguishes_overlap_from_capability_gap():
    with client() as app:
        compatible = app.post("/api/v1/compatibility/report", headers=headers(), json={
            "server_id": "oem-diagnostics-v2", "client_versions": ["2025-11-25", "2026-07-28"],
            "required_capabilities": ["diagnostics_lookup"],
        })
        assert compatible.status_code == 200
        assert compatible.json()["selected_protocol_version"] == "2026-07-28"
        assert compatible.json()["semantic_downgrade"] is False

        no_overlap = app.post("/api/v1/compatibility/report", headers=headers(), json={
            "server_id": "oem-diagnostics-v2", "client_versions": ["2025-03-26"],
        })
        assert no_overlap.status_code == 200
        assert no_overlap.json()["compatible"] is False
        assert no_overlap.json()["selected_protocol_version"] is None


def test_unknown_versions_are_rejected_and_workspaces_are_scoped():
    with client() as app:
        invalid = app.post("/api/v1/compatibility/report", headers=headers(), json={
            "server_id": "oem-diagnostics-v2", "client_versions": ["2030-01-01"],
        })
        assert invalid.status_code == 422
        assert invalid.json()["error"]["category"] == "unsupported_protocol_version"

        denied = app.get("/api/v1/vehicles?workspace_id=dealer-west", headers=headers("demo-owner"))
        assert denied.status_code == 403


def test_capability_catalogue_uses_authenticated_workspace():
    with client() as app:
        response = app.get("/api/v1/capabilities?workspace_id=dealer-north", headers=headers())
        assert response.status_code == 200
        assert response.json()["capabilities"][0]["name"] == "diagnostics_lookup"
