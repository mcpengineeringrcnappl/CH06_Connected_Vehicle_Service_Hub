import pytest

from app.compatibility import ProtocolNegotiationError, assess_compatibility


def test_selects_newest_explicit_shared_version():
    report = assess_compatibility(
        ["2025-06-18", "2025-11-25", "2026-07-28"],
        ["2025-06-18", "2025-11-25"],
        {"maintenance_windows"},
        {"maintenance_windows", "vehicle_record"},
    )
    assert report.compatible is True
    assert report.selected_protocol_version == "2025-11-25"
    assert report.missing_capabilities == ()


def test_refuses_silent_version_fallback_when_no_versions_overlap():
    report = assess_compatibility(["2025-11-25"], ["2025-03-26"], set(), {"vehicle_status"})
    assert report.compatible is False
    assert report.selected_protocol_version is None
    assert "connection refused" in report.reason


def test_reports_capability_gap_even_when_protocol_overlaps():
    report = assess_compatibility(["2025-11-25"], ["2025-11-25"], {"schedule_maintenance"}, {"maintenance_windows"})
    assert report.compatible is False
    assert report.selected_protocol_version == "2025-11-25"
    assert report.missing_capabilities == ("schedule_maintenance",)


def test_rejects_unrecognized_protocol_declaration():
    with pytest.raises(ProtocolNegotiationError, match="Unsupported protocol version"):
        assess_compatibility(["2030-01-01"], ["2025-11-25"], set(), set())
