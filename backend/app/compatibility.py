from dataclasses import dataclass


SUPPORTED_PROTOCOL_VERSIONS = (
    "2025-03-26",
    "2025-06-18",
    "2025-11-25",
    "2026-07-28",
)


class ProtocolNegotiationError(ValueError):
    pass


@dataclass(frozen=True)
class CompatibilityReport:
    compatible: bool
    selected_protocol_version: str | None
    missing_capabilities: tuple[str, ...]
    reason: str


def assess_compatibility(
    client_versions: list[str],
    server_versions: list[str],
    required_capabilities: set[str],
    server_capabilities: set[str],
) -> CompatibilityReport:
    """Select the newest declared shared version and report capability gaps."""
    if not client_versions or not server_versions:
        raise ProtocolNegotiationError("Both peers must declare at least one protocol version.")

    unknown_versions = (set(client_versions) | set(server_versions)) - set(SUPPORTED_PROTOCOL_VERSIONS)
    if unknown_versions:
        raise ProtocolNegotiationError(
            f"Unsupported protocol version declaration: {', '.join(sorted(unknown_versions))}."
        )

    shared = set(client_versions) & set(server_versions)
    if not shared:
        return CompatibilityReport(False, None, (), "No shared protocol version; connection refused.")

    selected = max(shared, key=SUPPORTED_PROTOCOL_VERSIONS.index)
    missing = tuple(sorted(required_capabilities - server_capabilities))
    if missing:
        return CompatibilityReport(
            False,
            selected,
            missing,
            "Protocol version is shared, but required capabilities are unavailable.",
        )
    return CompatibilityReport(True, selected, (), "Protocol version and required capabilities are compatible.")
