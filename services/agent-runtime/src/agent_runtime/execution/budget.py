"""Token + cost budget enforcement with mid-run warnings."""

from __future__ import annotations

import time
from dataclasses import dataclass, field
from typing import Any

from agent_runtime.errors import RUN_BUDGET_EXCEEDED, BudgetExceededError


@dataclass
class Budget:
    """Enforces the run's token and cost ceilings; never silently exceeded."""

    max_cost_usd: float
    max_tokens: int | None = None
    warn_at_percent: float = 80.0
    spent_cost_usd: float = 0.0
    spent_tokens: int = 0
    events: list[dict[str, Any]] = field(default_factory=list)
    _warned: bool = False

    @property
    def cost_fraction(self) -> float:
        if self.max_cost_usd <= 0:
            return 0.0
        return self.spent_cost_usd / self.max_cost_usd

    @property
    def token_fraction(self) -> float:
        if not self.max_tokens:
            return 0.0
        return self.spent_tokens / self.max_tokens

    def record(self, tokens: int, cost_usd: float) -> None:
        """Record usage; raises :class:`BudgetExceededError` when a ceiling is crossed."""
        self.spent_tokens += tokens
        self.spent_cost_usd += cost_usd

        if self.max_tokens is not None and self.spent_tokens > self.max_tokens:
            self.events.append(
                {"type": "budget.exceeded", "kind": "tokens", "spent": self.spent_tokens, "max": self.max_tokens,
                 "at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}
            )
            raise BudgetExceededError(
                f"token budget exceeded: {self.spent_tokens} > {self.max_tokens}",
                code=RUN_BUDGET_EXCEEDED,
                details={"spent_tokens": self.spent_tokens, "max_tokens": self.max_tokens},
            )
        if self.spent_cost_usd > self.max_cost_usd:
            self.events.append(
                {"type": "budget.exceeded", "kind": "cost", "spent": round(self.spent_cost_usd, 6),
                 "max": self.max_cost_usd, "at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}
            )
            raise BudgetExceededError(
                f"cost budget exceeded: {self.spent_cost_usd:.6f} > {self.max_cost_usd:.6f} USD",
                code=RUN_BUDGET_EXCEEDED,
                details={"spent_cost_usd": round(self.spent_cost_usd, 6), "max_cost_usd": self.max_cost_usd},
            )

        warn_fraction = self.warn_at_percent / 100.0
        if not self._warned and (
            (self.max_tokens is not None and self.token_fraction >= warn_fraction and self.max_tokens > 0)
            or (self.max_cost_usd > 0 and self.cost_fraction >= warn_fraction)
        ):
            self._warned = True
            self.events.append(
                {"type": "budget.warning", "at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                 "costFraction": round(self.cost_fraction, 4), "tokenFraction": round(self.token_fraction, 4)}
            )
