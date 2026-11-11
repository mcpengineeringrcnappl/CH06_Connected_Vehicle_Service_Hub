from datetime import datetime, timezone

from .compatibility import SUPPORTED_PROTOCOL_VERSIONS
from .vehicle_models import AppError

LIVE_PROTOCOL_VERSION = "2026-07-28"
FIXTURE_UPDATED_AT = "2026-11-08T10:00:00Z"
WORKSPACES = {
    "dealer-north": {"id": "dealer-north", "name": "Northstar Service Center", "region": "Synthetic northern service area"},
    "dealer-west": {"id": "dealer-west", "name": "Westline Mobility Workshop", "region": "Synthetic western service area"},
}
IDENTITIES = {
    "demo-owner": {"id": "owner-01", "name": "Alex Morgan", "role": "vehicle owner", "workspaces": ["dealer-north"]},
    "demo-advisor": {"id": "advisor-01", "name": "Riley Chen", "role": "service advisor", "workspaces": ["dealer-north", "dealer-west"]},
    "demo-integrator": {"id": "integrator-01", "name": "Sam Patel", "role": "integration engineer", "workspaces": list(WORKSPACES)},
    "demo-admin": {"id": "admin-01", "name": "Taylor Quinn", "role": "administrator", "workspaces": list(WORKSPACES)},
}
VEHICLES = {
    "VH-1042": {"vehicle_id": "VH-1042", "workspace_id": "dealer-north", "make": "Aster", "model": "Eon Touring", "model_year": 2025, "vin_masked": "1A2-XXXXXX-1042", "odometer_km": 28410, "powertrain": "Battery electric", "source": "vehicle://dealer-north/vehicles/VH-1042"},
    "VH-2088": {"vehicle_id": "VH-2088", "workspace_id": "dealer-west", "make": "Aster", "model": "Terra Cross", "model_year": 2024, "vin_masked": "5B6-XXXXXX-2088", "odometer_km": 51720, "powertrain": "Hybrid", "source": "vehicle://dealer-west/vehicles/VH-2088"},
}
DIAGNOSTICS = {
    "VH-1042": {"vehicle_id": "VH-1042", "captured_at": FIXTURE_UPDATED_AT, "ecu": "Powertrain Control Module", "code": "P0A80", "severity": "service soon", "description": "High-voltage battery performance is below the synthetic service threshold.", "freeze_frame": {"odometer_km": 28410, "ambient_c": 16}, "source": "oem://northstar/diagnostics/VH-1042/P0A80"},
    "VH-2088": {"vehicle_id": "VH-2088", "captured_at": FIXTURE_UPDATED_AT, "ecu": "Hybrid Control Module", "code": "P0A7F", "severity": "inspect", "description": "Hybrid battery capacity is below the synthetic service threshold.", "freeze_frame": {"odometer_km": 51720, "ambient_c": 21}, "source": "oem://westline/diagnostics/VH-2088/P0A7F"},
}
BULLETINS = {
    "VH-1042": [{"id": "SB-EV-204", "title": "Battery health inspection workflow", "revision": "3", "published_at": "2026-08-14", "source": "oem://northstar/bulletins/SB-EV-204"}],
    "VH-2088": [{"id": "SB-HY-118", "title": "Hybrid battery diagnostic connector check", "revision": "2", "published_at": "2026-07-02", "source": "oem://westline/bulletins/SB-HY-118"}],
}
CAPABILITY_NAMES = {
    "diagnostics_lookup": "tool", "maintenance_windows": "tool", "service_bulletins": "tool",
    "schedule_maintenance": "tool", "vehicle_record": "resource", "diagnostic_workflow": "prompt",
}
SIDE_EFFECT_CAPABILITIES = {"schedule_maintenance"}
SERVER_MANIFESTS = {
    "oem-diagnostics-v2": {
        "name": "OEM Diagnostics", "owner": "Aster OEM Integration", "status": "active",
        "protocol_versions": ["2025-11-25", LIVE_PROTOCOL_VERSION],
        "capabilities": ["diagnostics_lookup", "service_bulletins", "vehicle_record", "diagnostic_workflow"],
        "required_capabilities": ["diagnostics_lookup", "vehicle_record"], "live": True,
    },
    "dealer-maintenance-v1": {
        "name": "Dealer Maintenance Planner", "owner": "Northstar Service Network", "status": "active",
        "protocol_versions": ["2025-06-18", "2025-11-25"],
        "capabilities": ["maintenance_windows", "schedule_maintenance", "vehicle_record"],
        "required_capabilities": ["maintenance_windows"], "live": False,
    },
    "legacy-telematics-v1": {
        "name": "Legacy Telematics Gateway", "owner": "Fleet Systems Group", "status": "maintenance",
        "protocol_versions": ["2025-03-26"], "capabilities": ["vehicle_status"],
        "required_capabilities": ["vehicle_status"], "live": False,
    },
}
DEFAULT_CLIENT_VERSIONS = list(SUPPORTED_PROTOCOL_VERSIONS)


def authorize(actor: str, workspace_id: str) -> dict:
    identity = IDENTITIES.get(actor)
    if not identity or workspace_id not in identity["workspaces"]:
        raise AppError("permission_denied", "This identity is not authorized for the selected service workspace.", 403)
    return identity


def source(label: str, uri: str) -> dict:
    return {"provider": "synthetic-vehicle-systems", "label": label, "uri": uri,
            "updated_at": FIXTURE_UPDATED_AT, "classification": "synthetic"}


def get_vehicle(vehicle_id: str, workspace_id: str) -> dict:
    vehicle = VEHICLES.get(vehicle_id)
    if not vehicle or vehicle["workspace_id"] != workspace_id:
        raise AppError("not_found", "Vehicle is not available in this service workspace.", 404)
    return {**vehicle, "source_metadata": source("Synthetic vehicle registry", vehicle["source"])}


def diagnostics_lookup(vehicle_id: str, workspace_id: str) -> dict:
    vehicle = get_vehicle(vehicle_id, workspace_id)
    diagnostic = DIAGNOSTICS.get(vehicle_id)
    if not diagnostic:
        raise AppError("not_found", "No synthetic diagnostic record is available.", 404)
    return {"vehicle": vehicle, "diagnostic": diagnostic,
            "source": source("Synthetic ECU diagnostic snapshot", diagnostic["source"]),
            "limitation": "Diagnostic context only; this result is not a safety determination or repair instruction."}


def maintenance_windows(vehicle_id: str, workspace_id: str) -> dict:
    vehicle = get_vehicle(vehicle_id, workspace_id)
    return {"vehicle_id": vehicle_id, "windows": [
        {"slot_id": "WIN-0900", "starts_at": "2026-11-18T09:00:00-05:00", "duration_minutes": 90, "service_bay": "EV-02"},
        {"slot_id": "WIN-1330", "starts_at": "2026-11-19T13:30:00-05:00", "duration_minutes": 90, "service_bay": "EV-01"},
    ], "source": source("Synthetic service calendar", f"dealer://{workspace_id}/vehicles/{vehicle_id}/windows"),
        "vehicle_model": f"{vehicle['model_year']} {vehicle['make']} {vehicle['model']}"}


def service_bulletins(vehicle_id: str, workspace_id: str) -> dict:
    get_vehicle(vehicle_id, workspace_id)
    bulletins = BULLETINS.get(vehicle_id, [])
    return {"vehicle_id": vehicle_id, "bulletins": bulletins,
            "source": source("Synthetic service bulletin index", f"oem://{workspace_id}/vehicles/{vehicle_id}/bulletins")}


def vehicle_record(vehicle_id: str, workspace_id: str) -> dict:
    vehicle = get_vehicle(vehicle_id, workspace_id)
    return {"vehicle": vehicle, "diagnostic_summary": DIAGNOSTICS.get(vehicle_id),
            "source": source("Synthetic connected vehicle record", vehicle["source"]),
            "captured_at": datetime.now(timezone.utc).isoformat()}


class VehicleDomain:
    def __init__(self, store, actor: str, workspace_id: str, trace: str):
        authorize(actor, workspace_id)
        self.store = store
        self.actor = actor
        self.workspace_id = workspace_id
        self.trace = trace

    def vehicle(self, vehicle_id: str):
        self.store.guard(self.actor, self.workspace_id, "vehicle_record")
        return vehicle_record(vehicle_id, self.workspace_id)

    def diagnostics(self, vehicle_id: str):
        self.store.guard(self.actor, self.workspace_id, "diagnostics_lookup")
        return diagnostics_lookup(vehicle_id, self.workspace_id)

    def windows(self, vehicle_id: str):
        self.store.guard(self.actor, self.workspace_id, "maintenance_windows")
        return maintenance_windows(vehicle_id, self.workspace_id)

    def bulletins(self, vehicle_id: str):
        self.store.guard(self.actor, self.workspace_id, "service_bulletins")
        return service_bulletins(vehicle_id, self.workspace_id)
