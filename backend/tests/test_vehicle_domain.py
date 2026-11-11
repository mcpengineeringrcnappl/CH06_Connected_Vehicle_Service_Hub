import pytest

from app.vehicle_domain import authorize, diagnostics_lookup, get_vehicle
from app.vehicle_models import AppError


def test_vehicle_workspaces_and_roles_are_explicit():
    assert authorize("demo-owner", "dealer-north")["role"] == "vehicle owner"
    with pytest.raises(AppError) as error:
        authorize("demo-owner", "dealer-west")
    assert error.value.category == "permission_denied"


def test_vehicle_records_are_scoped_and_synthetic():
    vehicle = get_vehicle("VH-1042", "dealer-north")
    assert vehicle["vin_masked"] == "1A2-XXXXXX-1042"
    assert vehicle["source_metadata"]["classification"] == "synthetic"
    with pytest.raises(AppError) as error:
        get_vehicle("VH-2088", "dealer-north")
    assert error.value.status == 404


def test_diagnostic_result_carries_source_and_limitations():
    result = diagnostics_lookup("VH-1042", "dealer-north")
    assert result["diagnostic"]["code"] == "P0A80"
    assert result["source"]["uri"].startswith("oem://")
    assert "not a safety determination" in result["limitation"]
