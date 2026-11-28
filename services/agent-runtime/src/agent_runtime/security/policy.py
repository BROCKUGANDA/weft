"""Governance policy engine.

The policy engine is the only path to a consequential operation (product rule
4) and an agent can never authorize its own operation (product rule 5):
``requires_approval`` produces an ``ApprovalRequest`` for a human, never an
execution.
"""

from __future__ import annotations

import os
import re
from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Any

from agent_runtime.errors import POLICY_APPROVAL_REQUIRED, PolicyViolationError
from agent_runtime.vocabulary import execution_level_allows, risk_allows

if TYPE_CHECKING:
    from agent_runtime.tools.base import ToolContext


@dataclass
class PolicyDecision:
    allowed: bool
    requires_approval: bool = False
    reason: str = ""
    code: str = "WEFT-POLICY-001"


@dataclass
class PolicyEngine:
    """Loaded from ``config/policies/default.yaml`` plus per-run constraints."""

    policy: dict[str, Any]
    #: Run-scoped allowlist (mission.allowedToolIds); empty means "all registered".
    run_allowed_tool_ids: list[str] = field(default_factory=list)
    run_allow_unlisted: bool = False

    # -- lookups --------------------------------------------------------------

    @property
    def emergency_stop(self) -> bool:
        stop = self.policy.get("emergency_stop", {})
        return bool(stop.get("active", False)) if isinstance(stop, dict) else False

    @property
    def require_approval_for_risk(self) -> list[str]:
        return list(self.policy.get("require_approval_for_risk", ["medium", "high", "critical"]))

    @property
    def denied_tool_ids(self) -> list[str]:
        return list(self.policy.get("denied_tool_ids", []))

    @property
    def denied_resource_patterns(self) -> list[str]:
        return list(self.policy.get("denied_resource_patterns", []))

    @property
    def secret_protected(self) -> dict[str, str]:
        """tool_id -> required env var name."""
        result: dict[str, str] = {}
        for entry in self.policy.get("secret_protected_tools", []):
            if isinstance(entry, dict) and entry.get("tool_id") and entry.get("env"):
                result[str(entry["tool_id"])] = str(entry["env"])
        return result

    @property
    def network(self) -> dict[str, Any]:
        net = self.policy.get("network", {})
        return net if isinstance(net, dict) else {}

    @property
    def egress_allowlist(self) -> list[str]:
        return [str(host) for host in self.network.get("egress_allowlist", [])]

    # -- checks ---------------------------------------------------------------

    def check_tool(self, definition: Any, ctx: ToolContext) -> PolicyDecision:
        """Gate a tool invocation against policy and the run's own authority."""
        if self.emergency_stop:
            return PolicyDecision(allowed=False, reason="organization emergency stop is active")

        tool_id = definition.id
        if tool_id in self.denied_tool_ids:
            return PolicyDecision(allowed=False, reason=f"tool {tool_id} is denied by policy")

        for pattern in self.denied_resource_patterns:
            if re.fullmatch(pattern.replace("*", ".*"), tool_id):
                return PolicyDecision(allowed=False, reason=f"tool {tool_id} matches denied pattern {pattern!r}")

        # The run's own allowlist (from the mission/agent config) is checked first:
        # an agent may never call a tool it was not granted.
        run_allowed = ctx.allowed_tool_ids or self.run_allowed_tool_ids
        allow_unlisted = ctx.allow_unlisted_tools or self.run_allow_unlisted
        if run_allowed and tool_id not in run_allowed:
            return PolicyDecision(allowed=False, reason=f"tool {tool_id} is not in the run's allowed tool list")
        if not run_allowed and not allow_unlisted:
            # Conservative default when a run grants nothing: no tools at all.
            return PolicyDecision(allowed=False, reason="run grants no allowed tool list")

        # Execution-level ceiling: the run's granted level is fixed at start and
        # an agent can never raise it (no self-authorization).
        required_level = getattr(definition, "required_execution_level", "observe")
        if not execution_level_allows(ctx.execution_level, required_level):
            return PolicyDecision(
                allowed=False,
                reason=(
                    f"tool {tool_id} requires execution level {required_level}; "
                    f"run grants {ctx.execution_level}"
                ),
            )

        # Risk gate: risky tools execute only after a human approval bound to
        # the operation fingerprint.
        risk = getattr(definition, "risk", "none")
        if risk in self.require_approval_for_risk:
            return PolicyDecision(
                allowed=False,
                requires_approval=True,
                code=POLICY_APPROVAL_REQUIRED,
                reason=f"tool {tool_id} has risk {risk}; human approval required",
            )

        # Secret-protected tools fail closed when the credential is absent.
        env_name = self.secret_protected.get(tool_id)
        if env_name and not os.environ.get(env_name):
            return PolicyDecision(allowed=False, reason=f"tool {tool_id} requires credential from env {env_name}")

        return PolicyDecision(allowed=True, reason="allowed")

    def check_execution_level_ceiling(self, requested_level: str, ctx: ToolContext) -> None:
        """Reject attempts to raise the run's execution level (self-authorization)."""
        ceiling = self.policy.get("max_execution_level_without_approval", "execute")
        if not execution_level_allows(ceiling, requested_level):
            raise PolicyViolationError(
                f"requested execution level {requested_level} exceeds policy ceiling {ceiling}",
                details={"requested": requested_level, "ceiling": ceiling},
            )
        if not execution_level_allows(ctx.execution_level, requested_level):
            raise PolicyViolationError(
                f"requested execution level {requested_level} exceeds the run's granted level {ctx.execution_level}",
                details={"requested": requested_level, "granted": ctx.execution_level},
            )

    def risk_within_ceiling(self, risk: str, max_risk: str | None) -> bool:
        return risk_allows(max_risk, risk)
