"""Provider adapter contract tests: respx-mocked HTTP adapters + the simulation adapter."""

from __future__ import annotations

import pytest

from agent_runtime.errors import (
    ModelRateLimitedError,
    ModelTimeoutError,
    ProviderUnavailableError,
)
from agent_runtime.providers.anthropic_style import AnthropicStyleAdapter
from agent_runtime.providers.base import ModelMessage, ModelRequest
from agent_runtime.providers.openai_compatible import OpenAICompatibleAdapter
from agent_runtime.providers.simulation import SimulationAdapter
from agent_runtime.telemetry.traces import SpanCollector

OPENAI_URL = "https://api.openai.com/v1/chat/completions"
ANTHROPIC_URL = "https://api.anthropic.com/v1/messages"


def _request(model: str = "gpt-4o", **kwargs) -> ModelRequest:
    defaults = dict(messages=[ModelMessage(role="user", content="hello")], model=model)
    defaults.update(kwargs)
    return ModelRequest(**defaults)


class TestOpenAICompatibleAdapter:
    @pytest.mark.asyncio
    async def test_parses_chat_completion(self, respx_mock, monkeypatch):
        monkeypatch.setenv("OPENAI_API_KEY", "sk-test-redacted")
        respx_mock.post(OPENAI_URL).respond(
            json={
                "choices": [{"message": {"role": "assistant", "content": "hello there"}, "finish_reason": "stop"}],
                "usage": {"prompt_tokens": 11, "completion_tokens": 7},
                "model": "gpt-4o",
            }
        )
        adapter = OpenAICompatibleAdapter("openai", "https://api.openai.com/v1", "OPENAI_API_KEY")
        response = await adapter.complete(_request())
        assert response.content == "hello there"
        assert response.tool_calls == []
        assert response.usage.prompt_tokens == 11
        assert response.usage.completion_tokens == 7
        assert response.finish_reason == "stop"

    @pytest.mark.asyncio
    async def test_parses_tool_calls(self, respx_mock, monkeypatch):
        monkeypatch.setenv("OPENAI_API_KEY", "sk-test-redacted")
        respx_mock.post(OPENAI_URL).respond(
            json={
                "choices": [
                    {
                        "message": {
                            "role": "assistant",
                            "content": None,
                            "tool_calls": [
                                {
                                    "id": "call_1",
                                    "type": "function",
                                    "function": {"name": "arithmetic", "arguments": '{"expression": "1+2"}'},
                                }
                            ],
                        },
                        "finish_reason": "tool_calls",
                    }
                ],
                "usage": {"prompt_tokens": 5, "completion_tokens": 5},
            }
        )
        adapter = OpenAICompatibleAdapter("openai", "https://api.openai.com/v1", "OPENAI_API_KEY")
        response = await adapter.complete(_request())
        assert len(response.tool_calls) == 1
        assert response.tool_calls[0].name == "arithmetic"
        assert response.tool_calls[0].arguments == {"expression": "1+2"}
        assert response.finish_reason == "tool_use"

    @pytest.mark.asyncio
    async def test_missing_credential_raises_without_network(self, monkeypatch):
        monkeypatch.delenv("OPENAI_API_KEY", raising=False)
        adapter = OpenAICompatibleAdapter("openai", "https://api.openai.com/v1", "OPENAI_API_KEY")
        with pytest.raises(ProviderUnavailableError) as excinfo:
            await adapter.complete(_request())
        assert "OPENAI_API_KEY" in excinfo.value.message

    @pytest.mark.asyncio
    async def test_429_maps_to_rate_limited(self, respx_mock, monkeypatch):
        monkeypatch.setenv("OPENAI_API_KEY", "sk-test-redacted")
        respx_mock.post(OPENAI_URL).respond(status_code=429, json={"error": {"message": "slow down"}})
        adapter = OpenAICompatibleAdapter("openai", "https://api.openai.com/v1", "OPENAI_API_KEY")
        with pytest.raises(ModelRateLimitedError):
            await adapter.complete(_request())

    @pytest.mark.asyncio
    async def test_5xx_maps_to_provider_unavailable(self, respx_mock, monkeypatch):
        monkeypatch.setenv("OPENAI_API_KEY", "sk-test-redacted")
        respx_mock.post(OPENAI_URL).respond(status_code=503, json={})
        adapter = OpenAICompatibleAdapter("openai", "https://api.openai.com/v1", "OPENAI_API_KEY")
        with pytest.raises(ProviderUnavailableError):
            await adapter.complete(_request())


class TestAnthropicStyleAdapter:
    @pytest.mark.asyncio
    async def test_parses_messages_response(self, respx_mock, monkeypatch):
        monkeypatch.setenv("ANTHROPIC_API_KEY", "sk-ant-test-redacted")
        respx_mock.post(ANTHROPIC_URL).respond(
            json={
                "content": [{"type": "text", "text": "answer"}],
                "usage": {"input_tokens": 9, "output_tokens": 4},
                "stop_reason": "end_turn",
                "model": "claude-sonnet-4-5",
            }
        )
        adapter = AnthropicStyleAdapter("anthropic", "https://api.anthropic.com", "ANTHROPIC_API_KEY")
        response = await adapter.complete(_request(model="claude-sonnet-4-5"))
        assert response.content == "answer"
        assert response.usage.prompt_tokens == 9
        assert response.usage.completion_tokens == 4
        assert response.finish_reason == "end_turn"

    @pytest.mark.asyncio
    async def test_parses_tool_use_blocks(self, respx_mock, monkeypatch):
        monkeypatch.setenv("ANTHROPIC_API_KEY", "sk-ant-test-redacted")
        respx_mock.post(ANTHROPIC_URL).respond(
            json={
                "content": [
                    {"type": "tool_use", "id": "toolu_1", "name": "json_query", "input": {"path": "a.b", "data": {}}}
                ],
                "usage": {"input_tokens": 9, "output_tokens": 4},
                "stop_reason": "tool_use",
            }
        )
        adapter = AnthropicStyleAdapter("anthropic", "https://api.anthropic.com", "ANTHROPIC_API_KEY")
        response = await adapter.complete(_request(model="claude-sonnet-4-5"))
        assert response.tool_calls[0].name == "json_query"
        assert response.finish_reason == "tool_use"

    @pytest.mark.asyncio
    async def test_429_maps_to_rate_limited(self, respx_mock, monkeypatch):
        monkeypatch.setenv("ANTHROPIC_API_KEY", "sk-ant-test-redacted")
        respx_mock.post(ANTHROPIC_URL).respond(status_code=429, json={"error": {}})
        adapter = AnthropicStyleAdapter("anthropic", "https://api.anthropic.com", "ANTHROPIC_API_KEY")
        with pytest.raises(ModelRateLimitedError):
            await adapter.complete(_request(model="claude-sonnet-4-5"))


class TestSimulationAdapter:
    @pytest.mark.asyncio
    async def test_deterministic_output(self):
        adapter = SimulationAdapter()
        request = _request(
            model="weft-sim-core-1",
            response_schema={"type": "object", "properties": {"summary": {"type": "string"}}, "required": ["summary"]},
        )
        first = await adapter.complete(request)
        second = await adapter.complete(request)
        assert first.content == second.content
        assert first.usage.prompt_tokens == second.usage.prompt_tokens

    @pytest.mark.asyncio
    async def test_provider_timeout_scenario(self):
        adapter = SimulationAdapter()
        request = _request(model="weft-sim-core-1", metadata={"weft_scenario": "provider_timeout"})
        with pytest.raises(ModelTimeoutError):
            await adapter.complete(request)


class TestRegistry:
    @pytest.mark.asyncio
    async def test_retries_rate_limit_then_succeeds(self, providers):
        adapter = providers.get_adapter("simulation")
        assert isinstance(adapter, SimulationAdapter)
        request = _request(
            model="weft-sim-core-1",
            metadata={"weft_scenario": "rate_limiting", "correlation_id": "req_retry_once"},
        )
        response = await providers.complete("simulation", request, trace=SpanCollector(), initial_delay_s=0.0)
        assert response.finish_reason == "stop"
        assert adapter.call_count == 2  # one scripted 429, then success

    @pytest.mark.asyncio
    async def test_timeout_scenario_raises_after_retries(self, providers):
        request = _request(
            model="weft-sim-core-1",
            metadata={"weft_scenario": "provider_timeout"},
        )
        with pytest.raises(ModelTimeoutError):
            await providers.complete("simulation", request, max_attempts=2, initial_delay_s=0.0)

    @pytest.mark.asyncio
    async def test_unknown_model_rejected(self, providers):
        request = _request(model="totally-made-up-model")
        with pytest.raises(Exception) as excinfo:
            await providers.complete("simulation", request)
        assert "not declared" in str(excinfo.value)

    @pytest.mark.asyncio
    async def test_disabled_provider_requires_credential(self, providers):
        with pytest.raises(ProviderUnavailableError) as excinfo:
            providers.get_adapter("openai")
        assert "not configured" in excinfo.value.message

    def test_pricing_lookup_and_computation(self, providers):
        cost = providers.pricing.cost_for("openai", "gpt-4o", 1000, 200)
        assert cost == pytest.approx(1000 / 1_000_000 * 2.5 + 200 / 1_000_000 * 10.0)
        entry = providers.pricing.entry_for("openai", "gpt-4o")
        assert entry["source"].startswith("https://")

    def test_pricing_missing_entry_raises(self, providers):
        from agent_runtime.errors import IntegrationConfigError

        with pytest.raises(IntegrationConfigError):
            providers.pricing.cost_for("simulation", "nonexistent-model", 10, 10)

    @pytest.mark.asyncio
    async def test_usage_records_accumulate(self, providers):
        request = _request(model="weft-sim-core-1")
        await providers.complete("simulation", request)
        await providers.complete("simulation", request)
        total = providers.total_usage()
        assert total.prompt_tokens > 0
        assert total.total_tokens == total.prompt_tokens + total.completion_tokens
        assert len(providers.usage_records) == 2
        assert all(record.cost_usd == 0.0 for record in providers.usage_records)  # simulation pricing is 0.0
