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

TOOL_UNAVAILABLE = "WEFT-TOOL-001"
TOOL_AUTHORIZATION_EXPIRED = "WEFT-TOOL-002"
TOOL_PERMISSION_DENIED = "WEFT-PERM-001"
TOOL_TIMEOUT = "WEFT-TOOL-003"
TOOL_EXECUTION_FAILED = "WEFT-TOOL-003"

POLICY_BLOCKED = "WEFT-POLICY-001"
POLICY_APPROVAL_REQUIRED = "WEFT-POLICY-002"

RUN_STATE_INVALID = "WEFT-RUN-001"
RUN_BUDGET_EXCEEDED = "WEFT-RUN-002"
RUN_TIMEOUT = "WEFT-RUN-003"

GRAPH_INVALID_CONNECTION = "WEFT-GRAPH-001"
GRAPH_MISSING_JOIN = "WEFT-GRAPH-001"
GRAPH_CYCLE = "WEFT-GRAPH-002"
GRAPH_BROKEN_REFERENCE = "WEFT-GRAPH-003"

DATA_VALIDATION_FAILED = "WEFT-DATA-001"
DATA_NOT_FOUND = "WEFT-DATA-002"

INTEGRATION_CONFIG = "WEFT-INT-001"
PLATFORM_UNAVAILABLE = "WEFT-PLATFORM-001"
PLATFORM_INTERNAL = "WEFT-PLATFORM-002"

# --- remaining canonical codes (mirrored from @weft/shared-types ids.ts) -----
UNAUTHORIZED = "WEFT-AUTH-001"
INVALID_TOKEN = "WEFT-AUTH-002"
EXPIRED_TOKEN = "WEFT-AUTH-003"
PERMISSION_DENIED = "WEFT-PERM-001"
INSUFFICIENT_ROLE = "WEFT-PERM-002"
AGENT_VALIDATION_FAILED = "WEFT-AGENT-001"
AGENT_NOT_FOUND = "WEFT-AGENT-002"
CONNECTOR_FAILED = "WEFT-CONN-001"
CONNECTOR_NOT_FOUND = "WEFT-CONN-002"
EVALUATION_FAILED = "WEFT-EVAL-001"
SYNC_CONFLICT = "WEFT-SYNC-001"
SYNC_PROTOCOL = "WEFT-SYNC-002"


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


# Literal mirror of HTTP_STATUS_BY_CODE in @weft/shared-types (ids.ts).
# scripts/check-vocabulary-parity.mjs fails on any drift between the copies.
HTTP_STATUS_BY_CODE: dict[str, int] = {
    "WEFT-AUTH-001": 401,
    "WEFT-AUTH-002": 401,
    "WEFT-AUTH-003": 401,
    "WEFT-PERM-001": 403,
    "WEFT-PERM-002": 403,
    "WEFT-AGENT-001": 422,
    "WEFT-AGENT-002": 404,
    "WEFT-GRAPH-001": 422,
    "WEFT-GRAPH-002": 404,
    "WEFT-GRAPH-003": 409,
    "WEFT-TOOL-001": 422,
    "WEFT-TOOL-002": 404,
    "WEFT-TOOL-003": 409,
    "WEFT-MODEL-001": 422,
    "WEFT-MODEL-002": 404,
    "WEFT-MODEL-003": 422,
    "WEFT-RUN-001": 409,
    "WEFT-RUN-002": 404,
    "WEFT-RUN-003": 409,
    "WEFT-POLICY-001": 403,
    "WEFT-POLICY-002": 409,
    "WEFT-SYNC-001": 409,
    "WEFT-SYNC-002": 409,
    "WEFT-DATA-001": 422,
    "WEFT-DATA-002": 404,
    "WEFT-PLATFORM-001": 503,
    "WEFT-PLATFORM-002": 500,
    "WEFT-CONN-001": 502,
    "WEFT-CONN-002": 404,
    "WEFT-EVAL-001": 422,
    "WEFT-INT-001": 429,
}


def http_status_for(code: str) -> int:
    return HTTP_STATUS_BY_CODE.get(code, 500)
