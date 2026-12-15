"""Provider registry: capability lookup, rate limiting, retry, timeout, usage.

Models exist ONLY when declared in ``config/providers.yaml`` with capability
metadata; nothing in code invents a model. Real providers are usable only when
the environment variable named by ``auth_env`` is present.
"""

from __future__ import annotations

import asyncio
import time
from collections import deque
from dataclasses import dataclass, field
from typing import Any

import structlog
from tenacity import AsyncRetrying, retry_if_exception_type, stop_after_attempt, wait_exponential

from agent_runtime.config import ConfigBundle
from agent_runtime.errors import (
    DataNotFoundError,
    IntegrationConfigError,
    ModelRateLimitedError,
    ModelTimeoutError,
    ProviderUnavailableError,
)
from agent_runtime.providers.base import (
    ModelAdapter,
    ModelRateLimitedError,
    ModelRequest,
    ModelResponse,
    Usage,
)
from agent_runtime.security.redaction import redact_mapping
from agent_runtime.telemetry.metrics import METRICS
from agent_runtime.telemetry.traces import SpanCollector

logger = structlog.get_logger(__name__)

# Retryable provider failures: unavailability/transport and rate limiting.
RETRYABLE_EXCEPTIONS = (ProviderUnavailableError, ModelRateLimitedError)


@dataclass
class ProviderEntry:
    name: str
    adapter: str
    base_url: str
    auth_env: str | None
    enabled: bool
    rate_limit: dict[str, int]
    models: list[dict[str, Any]]
    _call_times: deque[float] = field(default_factory=deque)

    def has_credentials(self) -> bool:
        import os

        return bool(self.auth_env) and bool(os.environ.get(self.auth_env))

    @property
    def requires_credentials(self) -> bool:
        return bool(self.auth_env)

    def model_ids(self) -> list[str]:
        return [str(m.get("id", "")) for m in self.models]

    def model(self, model_id: str) -> dict[str, Any]:
        for m in self.models:
            if m.get("id") == model_id:
                return m
        raise DataNotFoundError(
            f"model {model_id!r} is not declared for provider {self.name!r} in providers.yaml",
            details={"provider": self.name, "model": model_id},
        )


@dataclass
class UsageRecord:
    provider: str
    model: str
    prompt_tokens: int
    completion_tokens: int
    cost_usd: float
    occurred_at: str

    def to_dict(self) -> dict[str, Any]:
        return {
            "provider": self.provider,
            "model": self.model,
            "promptTokens": self.prompt_tokens,
            "completionTokens": self.completion_tokens,
            "totalTokens": self.prompt_tokens + self.completion_tokens,
            "costUsd": round(self.cost_usd, 8),
            "occurredAt": self.occurred_at,
        }


class PricingConfig:
    """Versioned pricing loaded from ``config/models.json``.

    Prices are never invented in code: every lookup resolves to a config entry
    with a ``source`` field. Unknown price -> error, never a guess.
    """

    def __init__(self, document: dict[str, Any]) -> None:
        self.version = str(document.get("version", "0"))
        self.entries: list[dict[str, Any]] = list(document.get("entries", []))

    def entry_for(self, provider: str, model: str, as_of: str | None = None) -> dict[str, Any]:
        candidates = [
            e for e in self.entries if e.get("provider") == provider and e.get("model") == model
        ]
        if not candidates:
            raise IntegrationConfigError(
                f"no pricing entry for {provider}/{model}; add one to config/models.json with a source field",
                details={"provider": provider, "model": model},
            )
        candidates.sort(key=lambda e: str(e.get("effective_from", "")), reverse=True)
        if as_of:
            eligible = [e for e in candidates if str(e.get("effective_from", "")) <= as_of]
            if eligible:
                return eligible[0]
        return candidates[0]

    def cost_for(self, provider: str, model: str, prompt_tokens: int, completion_tokens: int) -> float:
        entry = self.entry_for(provider, model)
        prompt_per_1m = float(entry.get("prompt_per_1m", 0.0))
        completion_per_1m = float(entry.get("completion_per_1m", 0.0))
        return (prompt_tokens / 1_000_000) * prompt_per_1m + (completion_tokens / 1_000_000) * completion_per_1m


class ProviderRegistry:
    """Builds adapters from config and mediates every model call."""

    def __init__(
        self,
        bundle: ConfigBundle,
        adapters: dict[str, ModelAdapter] | None = None,
        pricing: PricingConfig | None = None,
        max_retry_attempts: int = 3,
        retry_initial_delay_s: float = 0.5,
    ) -> None:
        self._bundle = bundle
        self._entries: dict[str, ProviderEntry] = {}
        self.usage_records: list[UsageRecord] = []
        self.max_retry_attempts = max_retry_attempts
        self.retry_initial_delay_s = retry_initial_delay_s

        from agent_runtime.providers.anthropic_style import AnthropicStyleAdapter
        from agent_runtime.providers.openai_compatible import OpenAICompatibleAdapter
        from agent_runtime.providers.simulation import SimulationAdapter

        self._adapter_factories: dict[str, Any] = {
            "simulation": SimulationAdapter,
            "openai_compatible": OpenAICompatibleAdapter,
            "anthropic_style": AnthropicStyleAdapter,
        }
        self._adapters: dict[str, ModelAdapter] = dict(adapters or {})
        self.pricing = pricing or PricingConfig(bundle.pricing)

        for raw in bundle.provider_entries:
            entry = ProviderEntry(
                name=str(raw.get("name", "")),
                adapter=str(raw.get("adapter", "")),
                base_url=str(raw.get("base_url", "") or ""),
                auth_env=raw.get("auth_env"),
                enabled=bool(raw.get("enabled", False)),
                rate_limit=dict(raw.get("rate_limit", {}) or {}),
                models=list(raw.get("models", []) or []),
            )
            self._entries[entry.name] = entry
            if entry.name not in self._adapters:
                factory = self._adapter_factories.get(entry.adapter)
                if factory is None:
                    raise IntegrationConfigError(f"unknown adapter type {entry.adapter!r}")
                self._adapters[entry.name] = factory(
                    provider_name=entry.name,
                    base_url=entry.base_url,
                    auth_env=entry.auth_env,
                )

    # -- inspection -----------------------------------------------------------

    def provider_names(self) -> list[str]:
        return list(self._entries)

    def entry(self, provider: str) -> ProviderEntry:
        entry = self._entries.get(provider)
        if entry is None:
            raise DataNotFoundError(f"unknown provider {provider!r}", details={"provider": provider})
        return entry

    def is_configured(self, provider: str) -> bool:
        entry = self.entry(provider)
        return entry.enabled and (not entry.requires_credentials or entry.has_credentials())

    def get_adapter(self, provider: str) -> ModelAdapter:
        if not self.is_configured(provider):
            entry = self.entry(provider)
            reason = (
                "provider disabled in providers.yaml"
                if not entry.enabled
                else f"missing credential in environment variable {entry.auth_env}"
            )
            raise ProviderUnavailableError(
                f"provider {provider!r} is not configured: {reason}",
                details={"provider": provider},
            )
        return self._adapters[provider]

    def model_capabilities(self, provider: str, model: str) -> dict[str, Any]:
        entry = self.entry(provider)
        record = entry.model(model)
        return dict(record.get("capabilities", {}) or {})

    def list_models(self) -> list[dict[str, Any]]:
        """Config-declared models with availability derived from credentials."""
        result: list[dict[str, Any]] = []
        for provider in self.provider_names():
            entry = self.entry(provider)
            configured = self.is_configured(provider)
            result.append(
                {
                    "provider": entry.name,
                    "adapter": entry.adapter,
                    "configured": configured,
                    "authEnv": entry.auth_env,
                    "models": [
                        {
                            "id": m.get("id"),
                            "displayName": m.get("display_name"),
                            "contextWindow": m.get("context_window"),
                            "capabilities": m.get("capabilities", {}),
                            "available": configured,
                        }
                        for m in entry.models
                    ],
                }
            )
        return result

    # -- rate limiting --------------------------------------------------------

    async def _enforce_rate_limit(self, entry: ProviderEntry) -> None:
        rpm = int(entry.rate_limit.get("requests_per_minute", 0) or 0)
        if rpm <= 0:
            return
        now = time.monotonic()
        window = 60.0
        while entry._call_times and now - entry._call_times[0] > window:
            entry._call_times.popleft()
        if len(entry._call_times) >= rpm:
            sleep_for = window - (now - entry._call_times[0])
            if sleep_for > 5:
                raise ModelRateLimitedError(
                    f"provider rate limit reached ({rpm}/min); retry after the window",
                    details={"provider": entry.name},
                )
            if sleep_for > 0:
                await asyncio.sleep(sleep_for)
        entry._call_times.append(time.monotonic())

    # -- completion -----------------------------------------------------------

    async def complete(
        self,
        provider: str,
        request: ModelRequest,
        *,
        trace: SpanCollector | None = None,
        max_attempts: int | None = None,
        initial_delay_s: float | None = None,
    ) -> ModelResponse:
        entry = self.entry(provider)
        entry.model(request.model)  # capability/config existence check
        adapter = self.get_adapter(provider)

        caps = self.model_capabilities(provider, request.model)
        if request.tools and not caps.get("tools", False):
            raise IntegrationConfigError(
                f"model {request.model} on provider {provider} does not declare tool capability",
                details={"model": request.model},
            )
        if request.response_schema and not caps.get("structured_output", False):
            raise IntegrationConfigError(
                f"model {request.model} on provider {provider} does not declare structured_output capability",
                details={"model": request.model},
            )

        await self._enforce_rate_limit(entry)
        attempts = max_attempts or self.max_retry_attempts
        delay = self.retry_initial_delay_s if initial_delay_s is None else initial_delay_s

        started = time.perf_counter()
        response: ModelResponse | None = None
        try:
            async for attempt in AsyncRetrying(
                stop=stop_after_attempt(attempts),
                wait=wait_exponential(multiplier=delay, min=0, max=8),
                retry=retry_if_exception_type(RETRYABLE_EXCEPTIONS),
                reraise=True,
            ):
                with attempt:
                    span_ctx = (
                        trace.span("model.complete", provider=provider, model=request.model,
                                   attempt=attempt.retry_state.attempt_number)
                        if trace
                        else _null_span()
                    )
                    with span_ctx:
                        try:
                            response = await asyncio.wait_for(
                                adapter.complete(request), timeout=request.timeout_s
                            )
                        except TimeoutError as exc:
                            raise ModelTimeoutError(
                                f"provider {provider} timed out after {request.timeout_s}s",
                                details={"provider": provider, "model": request.model},
                            ) from exc
        except ModelTimeoutError:
            METRICS.increment("weft_model_timeouts_total", {"provider": provider})
            raise
        latency_ms = (time.perf_counter() - started) * 1000.0

        assert response is not None
        METRICS.increment("weft_model_calls_total", {"provider": provider, "model": request.model})
        METRICS.observe("weft_model_latency_ms", latency_ms, {"provider": provider})

        record = UsageRecord(
            provider=provider,
            model=request.model,
            prompt_tokens=response.usage.prompt_tokens,
            completion_tokens=response.usage.completion_tokens,
            cost_usd=self.pricing.cost_for(
                provider, request.model, response.usage.prompt_tokens, response.usage.completion_tokens
            ),
            occurred_at=time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        )
        self.usage_records.append(record)
        response.latency_ms = round(latency_ms, 3)
        response.raw = redact_mapping(response.raw)
        logger.info(
            "model.complete",
            provider=provider,
            model=request.model,
            prompt_tokens=response.usage.prompt_tokens,
            completion_tokens=response.usage.completion_tokens,
            cost_usd=record.cost_usd,
            finish_reason=response.finish_reason,
        )
        return response

    def total_usage(self) -> Usage:
        prompt = sum(r.prompt_tokens for r in self.usage_records)
        completion = sum(r.completion_tokens for r in self.usage_records)
        return Usage(prompt, completion)


class _NullSpan:
    def __enter__(self) -> None:
        return None

    def __exit__(self, *args: Any) -> None:
        return None


def _null_span() -> _NullSpan:
    return _NullSpan()
