"""Typed exception hierarchy for the WEFT agent runtime.

Error codes mirror the platform taxonomy in ``@weft/shared-types`` (ids.ts,
ERROR_CODES). Every error serializes into the ``ApiFailure`` envelope defined
by ``@weft/validation-schemas``.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import UTC, datetime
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
    return datetime.now(UTC).isoformat().replace("+00:00", "Z")


@dataclass
class WeftError(Exception):
    """Base class for every runtime error; serializes to the ApiFailure envelope."""

    message: str = "internal error"
    code: str = PLATFORM_INTERNAL
    severity: str = "error"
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


@dataclass
class ModelError(WeftError):
    code: str = MODEL_PROVIDER_UNAVAILABLE
    retryable: bool = True


@dataclass
class ProviderUnavailableError(ModelError):
    """Provider is not configured, has no credential, or is unreachable."""


@dataclass
class ModelTimeoutError(ProviderUnavailableError):
    """Provider did not answer inside the request timeout."""


@dataclass
class ModelRateLimitedError(ModelError):
    code: str = MODEL_RATE_LIMITED


@dataclass
class ModelInvalidResponseError(ModelError):
    code: str = MODEL_INVALID_RESPONSE
    retryable: bool = False


# --- tools ------------------------------------------------------------------


@dataclass
class ToolError(WeftError):
    code: str = TOOL_EXECUTION_FAILED


@dataclass
class ToolPermissionDeniedError(ToolError):
    code: str = TOOL_PERMISSION_DENIED
    severity: str = "warning"
    retryable: bool = False


@dataclass
class ToolTimeoutError(ToolError):
    code: str = TOOL_TIMEOUT
    retryable: bool = True


class ToolExecutionError(ToolError):
    """Tool body failed. Carries a custom code when the failure is policy-driven."""

    def __init__(self, message: str, *, code: str = TOOL_EXECUTION_FAILED, **kwargs: Any) -> None:
        super().__init__(message=message, code=code, **kwargs)


@dataclass
class ToolRateLimitedError(ToolError):
    code: str = TOOL_EXECUTION_FAILED
    retryable: bool = True


class ApprovalRequiredError(ToolError):
    """A review/execute-level operation must be confirmed by a human.

    Carries a ready-to-persist ``ApprovalRequest`` object. The agent runtime
    never approves its own request; the run pauses in ``waiting_for_approval``.
    """

    def __init__(self, message: str, approval: dict[str, Any], **kwargs: Any) -> None:
        super().__init__(message=message, **kwargs)
        self.approval = approval


# --- policy / graph / data --------------------------------------------------


@dataclass
class PolicyViolationError(WeftError):
    code: str = POLICY_BLOCKED
    severity: str = "warning"


class GraphValidationError(WeftError):
    code: str = GRAPH_CYCLE
    severity: str = "error"
    retryable: bool = False

    def __init__(
        self,
        message: str,
        *,
        code: str = GRAPH_CYCLE,
        issues: list[dict[str, Any]] | None = None,
        **kwargs: Any,
    ) -> None:
        super().__init__(message=message, code=code, **kwargs)
        self.issues = issues or []


@dataclass
class DataValidationError(WeftError):
    code: str = DATA_VALIDATION_FAILED
    severity: str = "warning"
    retryable: bool = False


@dataclass
class DataNotFoundError(WeftError):
    code: str = DATA_NOT_FOUND
    severity: str = "warning"
    retryable: bool = False


@dataclass
class BudgetExceededError(WeftError):
    code: str = RUN_BUDGET_EXCEEDED
    severity: str = "warning"
    retryable: bool = False


@dataclass
class RunTimeoutError(WeftError):
    code: str = RUN_TIMEOUT
    retryable: bool = True


@dataclass
class IntegrationConfigError(WeftError):
    code: str = INTEGRATION_CONFIG
    retryable: bool = False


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
