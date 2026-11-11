from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class Contract(BaseModel):
    model_config = ConfigDict(extra="forbid")


class AppError(Exception):
    def __init__(self, category: str, message: str, status: int = 400, retryable: bool = False):
        super().__init__(message)
        self.category = category
        self.message = message
        self.status = status
        self.retryable = retryable


class VehicleRequestInput(Contract):
    workspace_id: Literal["dealer-north", "dealer-west"]
    vehicle_id: Literal["VH-1042", "VH-2088"]
    workflow: Literal["diagnostics", "maintenance"] = "diagnostics"
    question: str = Field(default="", max_length=500)


class CompatibilityInput(Contract):
    server_id: Literal["oem-diagnostics-v2", "dealer-maintenance-v1", "legacy-telematics-v1"]
    client_versions: list[str] = Field(min_length=1, max_length=8)
    required_capabilities: list[str] = Field(default_factory=list, max_length=20)


class CompatibilityOut(Contract):
    server_id: str
    server_name: str
    compatible: bool
    selected_protocol_version: str | None
    missing_capabilities: list[str]
    reason: str
    server_versions: list[str]
    client_versions: list[str]
    semantic_downgrade: Literal[False] = False


class RequestOut(Contract):
    id: str
    actor: str
    workspace_id: str
    vehicle_id: str
    workflow: Literal["diagnostics", "maintenance"]
    status: Literal["completed", "failed"]
    result: dict[str, object] | None = None
    error: dict[str, object] | None = None
    created_at: datetime
    correlation_id: str
    invocations: list[dict[str, object]] = Field(default_factory=list)


class MaintenancePreview(Contract):
    workspace_id: Literal["dealer-north", "dealer-west"]
    vehicle_id: Literal["VH-1042", "VH-2088"]
    slot_id: Literal["WIN-0900", "WIN-1330"]
    service_code: str = Field(min_length=3, max_length=40)
    notes: str = Field(default="", max_length=300)


class DecisionInput(Contract):
    decision: Literal["approve", "reject"]


class FeedbackInput(Contract):
    workspace_id: Literal["dealer-north", "dealer-west"]
    rating: Literal["helpful", "incorrect", "unsafe"]
    reason: str = Field(default="", max_length=500)
