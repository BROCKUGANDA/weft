"""Model adapter protocol and value types.

A ModelAdapter turns a normalized request into a ModelResponse. The runtime
never talks to a provider SDK directly; everything flows through this contract
so providers are swappable by config and the offline simulation is a
first-class adapter.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Protocol, runtime_checkable

from agent_runtime.errors import (
    MODEL_PROVIDER_UNAVAILABLE,
    MODEL_RATE_LIMITED,
    ModelRateLimitedError,
    ModelTimeoutError,
    ProviderUnavailableError,
)


@dataclass
class ModelMessage:
    role: str  # "system" | "user" | "assistant" | "tool"
    content: str
    name: str | None = None
    tool_call_id: str | None = None


@dataclass
class ToolSpec:
    """A tool offered to the model (JSON Schema typed)."""

    name: str
    description: str
    parameters: dict[str, Any]


@dataclass
class ToolCallRequest:
    call_id: str
    name: str
    arguments: dict[str, Any]


@dataclass
class Usage:
    prompt_tokens: int = 0
    completion_tokens: int = 0

    @property
    def total_tokens(self) -> int:
        return self.prompt_tokens + self.completion_tokens

    def __add__(self, other: Usage) -> Usage:
        return Usage(
            prompt_tokens=self.prompt_tokens + other.prompt_tokens,
            completion_tokens=self.completion_tokens + other.completion_tokens,
        )


@dataclass
class ModelRequest:
    model: str
    messages: list[ModelMessage]
    tools: list[ToolSpec] = field(default_factory=list)
    response_schema: dict[str, Any] | None = None
    temperature: float | None = None
    max_output_tokens: int | None = None
    seed: int | None = None
    stop_sequences: list[str] | None = None
    timeout_s: float = 120.0
    metadata: dict[str, Any] = field(default_factory=dict)


@dataclass
class ModelResponse:
    content: str | None
    tool_calls: list[ToolCallRequest]
    usage: Usage
    finish_reason: str
    provider: str
    model: str
    latency_ms: float = 0.0
    raw: dict[str, Any] = field(default_factory=dict)


@runtime_checkable
class ModelAdapter(Protocol):
    """Contract every provider adapter implements."""

    provider: str

    async def complete(self, request: ModelRequest) -> ModelResponse: ...


__all__ = [
    "MODEL_PROVIDER_UNAVAILABLE",
    "MODEL_RATE_LIMITED",
    "ModelAdapter",
    "ModelMessage",
    "ModelRateLimitedError",
    "ModelRequest",
    "ModelResponse",
    "ModelTimeoutError",
    "ProviderUnavailableError",
    "ToolCallRequest",
    "ToolSpec",
    "Usage",
]
