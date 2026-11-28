"""Typed exception hierarchy for the WEFT agent runtime.

Error codes mirror the platform taxonomy in ``@weft/shared-types`` (ids.ts,
ERROR_CODES). Every error serializes into the ``ApiFailure`` envelope defined
by ``@weft/validation-schemas``.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any

# --- canonical error codes used by this service -----------------------------
MODEL_PROVIDER_UNAVAILABLE = "WEFT-MODEL-001"
MODEL_RATE_LIMITED = "WEFT-MODEL-002"
MODEL_INVALID_RESPONSE = "WEFT-MODEL-003"

TOOL_PERMISSION_DENIED = "WEFT-TOOL-001"
TOOL_TIMEOUT = "WEFT-TOOL-002"
TOOL_EXECUTION_FAILED = "WEFT-TOOL-003"

POLICY_BLOCKED = "WEFT-POLICY-001"
POLICY_APPROVAL_REQUIRED = "WEFT-POLICY-002"

RUN_STATE_INVALID = "WEFT-RUN-001"
RUN_BUDGET_EXCEEDED = "WEFT-RUN-002"
RUN_TIMEOUT = "WEFT-RUN-003"

GRAPH_CYCLE = "WEFT-GRAPH-001"
GRAPH_MISSING_JOIN = "WEFT-GRAPH-002"
GRAPH_BROKEN_REFERENCE = "WEFT-GRAPH-003"

DATA_VALIDATION_FAILED = "WEFT-DATA-001"
DATA_NOT_FOUND = "WEFT-DATA-002"

INTEGRATION_CONFIG = "WEFT-INT-001"
PLATFORM_INTERNAL = "WEFT-PLATFORM-001"


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


@dataclass
class WeftError(Exception):
    """Base class for every runtime error; serializes to the ApiFailure envelope."""

    code: str = PLATFORM_INTERNAL
    severity: str = "error"
    message: str = "internal error"
    retryable: bool = False
    recovery: str | None = None
    details: dict[str, Any] = field(default_factory=dict)
    correlation_id: str | None = None

    def __post_init__(self) -> None:
        super().__init__(self.message)

    def to_payload(self, correlation_id: str | None = None) -> dict[str, Any]:
        return {
            "code": self.code,
            "severity": self.severity,
            "message": self.message,
            "correlationId": correlation_id or self.correlation_id or "req_unknown",
            "occurredAt": _now_iso(),
            "retryable": self.retryable,
            "recovery": self.recovery,
            "details": self.details or None,
        }


# --- model / provider -------------------------------------------------------


class ModelError(WeftError):
    code = MODEL_PROVIDER_UNAVAILABLE
    retryable = True


class ProviderUnavailableError(ModelError):
    """Provider is not configured, has no credential, or is unreachable."""


class ModelTimeoutError(ProviderUnavailableError):
    """Provider did not answer inside the request timeout."""


class ModelRateLimitedError(ModelError):
    code = MODEL_RATE_LIMITED


class ModelInvalidResponseError(ModelError):
    code = MODEL_INVALID_RESPONSE
    retryable = False


# --- tools ------------------------------------------------------------------


class ToolError(WeftError):
    code = TOOL_EXECUTION_FAILED


class ToolPermissionDeniedError(ToolError):
    code = TOOL_PERMISSION_DENIED
    severity = "warning"
    retryable = False


class ToolTimeoutError(ToolError):
    code = TOOL_TIMEOUT
    retryable = True


class ToolExecutionError(ToolError):
    def __init__(self, message: str, *, code: str = TOOL_EXECUTION_FAILED, **kwargs: Any) -> None:
        super().__init__(message=message, code=code, **kwargs)


class ToolRateLimitedError(ToolError):
    code = TOOL_EXECUTION_FAILED
    retryable = True


class ApprovalRequiredError(ToolError):
    """A review/execute-level operation must be confirmed by a human.

    Carries a ready-to-persist ``ApprovalRequest`` object. The agent runtime
    never approves its own request; the run pauses in ``waiting_for_approval``.
    """

    severity = "warning"
    retryable = False

    def __init__(self, message: str, approval: dict[str, Any], **kwargs: Any) -> None:
        super().__init__(message=message, **kwargs)
        self.approval = approval


# --- policy / graph / data --------------------------------------------------


class PolicyViolationError(WeftError):
    code = POLICY_BLOCKED
    severity = "warning"


class GraphValidationError(WeftError):
    code = GRAPH_CYCLE
    severity = "error"
    retryable = False

    def __init__(self, message: str, *, code: str = GRAPH_CYCLE, issues: list[dict[str, Any]] | None = None, **kwargs: Any) -> None:
        super().__init__(message=message, code=code, **kwargs)
        self.issues = issues or []


class DataValidationError(WeftError):
    code = DATA_VALIDATION_FAILED
    severity = "warning"
    retryable = False


class DataNotFoundError(WeftError):
    code = DATA_NOT_FOUND
    severity = "warning"
    retryable = False


class BudgetExceededError(WeftError):
    code = RUN_BUDGET_EXCEEDED
    severity = "warning"
    retryable = False


class RunTimeoutError(WeftError):
    code = RUN_TIMEOUT
    retryable = True


class IntegrationConfigError(WeftError):
    code = INTEGRATION_CONFIG
    retryable = False


HTTP_STATUS_BY_CODE_PREFIX: dict[str, int] = {
    "WEFT-MODEL": 502,
    "WEFT-TOOL": 400,
    "WEFT-POLICY": 403,
    "WEFT-RUN": 400,
    "WEFT-GRAPH": 422,
    "WEFT-DATA": 400,
    "WEFT-INT": 500,
    "WEFT-PLATFORM": 500,
}

STATUS_OVERRIDES: dict[str, int] = {
    TOOL_PERMISSION_DENIED: 403,
    POLICY_BLOCKED: 403,
    POLICY_APPROVAL_REQUIRED: 403,
    MODEL_RATE_LIMITED: 429,
    TOOL_TIMEOUT: 504,
    DATA_NOT_FOUND: 404,
    DATA_VALIDATION_FAILED: 422,
}


def http_status_for(code: str) -> int:
    if code in STATUS_OVERRIDES:
        return STATUS_OVERRIDES[code]
    return HTTP_STATUS_BY_CODE_PREFIX.get(code.rsplit("-", 1)[0], 500)
