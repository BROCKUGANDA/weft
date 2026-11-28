"""OpenAI-compatible chat-completions adapter (httpx, respx-testable)."""

from __future__ import annotations

import json
import os
import time
from typing import Any

import httpx

from agent_runtime.errors import (
    MODEL_RATE_LIMITED,
    ModelInvalidResponseError,
    ModelRateLimitedError,
    ProviderUnavailableError,
)
from agent_runtime.providers.base import (
    ModelRequest,
    ModelResponse,
    ToolCallRequest,
    Usage,
)


class OpenAICompatibleAdapter:
    """ Talks to any OpenAI-compatible ``/chat/completions`` endpoint."""

    def __init__(self, provider_name: str, base_url: str, auth_env: str | None) -> None:
        self.provider = provider_name
        self.base_url = base_url.rstrip("/") if base_url else "https://api.openai.com/v1"
        self.auth_env = auth_env

    def _headers(self) -> dict[str, str]:
        secret = os.environ.get(self.auth_env or "", "")
        if not secret:
            raise ProviderUnavailableError(
                f"missing credential in environment variable {self.auth_env}",
                details={"provider": self.provider, "auth_env": self.auth_env},
            )
        return {"Authorization": f"Bearer {secret}", "Content-Type": "application/json"}

    def _payload(self, request: ModelRequest) -> dict[str, Any]:
        messages: list[dict[str, Any]] = []
        for message in request.messages:
            entry: dict[str, Any] = {"role": message.role, "content": message.content}
            if message.role == "tool":
                entry = {
                    "role": "tool",
                    "tool_call_id": message.tool_call_id or message.name or "",
                    "content": message.content,
                }
            elif message.name and message.role != "assistant":
                entry["name"] = message.name
            messages.append(entry)

        payload: dict[str, Any] = {"model": request.model, "messages": messages}
        if request.temperature is not None:
            payload["temperature"] = request.temperature
        if request.max_output_tokens is not None:
            payload["max_tokens"] = request.max_output_tokens
        if request.seed is not None:
            payload["seed"] = request.seed
        if request.stop_sequences:
            payload["stop"] = request.stop_sequences
        if request.tools:
            payload["tools"] = [
                {"type": "function", "function": {"name": t.name, "description": t.description, "parameters": t.parameters}}
                for t in request.tools
            ]
            payload["tool_choice"] = "auto"
        if request.response_schema:
            payload["response_format"] = {
                "type": "json_schema",
                "json_schema": {"name": "weft_output", "strict": True, "schema": request.response_schema},
            }
        return payload

    async def complete(self, request: ModelRequest) -> ModelResponse:
        headers = self._headers()
        url = f"{self.base_url}/chat/completions"
        body = self._payload(request)
        started = time.perf_counter()
        try:
            async with httpx.AsyncClient(timeout=request.timeout_s) as client:
                response = await client.post(url, json=body, headers=headers)
        except httpx.TimeoutException as exc:
            raise ProviderUnavailableError(
                f"provider {self.provider} request timed out", details={"provider": self.provider}
            ) from exc
        except httpx.HTTPError as exc:
            raise ProviderUnavailableError(
                f"provider {self.provider} transport error: {type(exc).__name__}",
                details={"provider": self.provider},
            ) from exc

        if response.status_code == 429:
            raise ModelRateLimitedError(
                f"provider {self.provider} rate limited the request",
                code=MODEL_RATE_LIMITED,
                details={"provider": self.provider, "status": 429},
            )
        if response.status_code >= 500:
            raise ProviderUnavailableError(
                f"provider {self.provider} returned {response.status_code}",
                details={"provider": self.provider, "status": response.status_code},
            )
        if response.status_code >= 400:
            raise ModelInvalidResponseError(
                f"provider {self.provider} rejected the request ({response.status_code})",
                details={"provider": self.provider, "status": response.status_code},
            )

        try:
            data = response.json()
            choice = data["choices"][0]
            message = choice["message"]
            usage_data = data.get("usage", {})
            tool_calls = [
                ToolCallRequest(
                    call_id=str(tc["id"]),
                    name=str(tc["function"]["name"]),
                    arguments=json.loads(tc["function"].get("arguments") or "{}"),
                )
                for tc in message.get("tool_calls") or []
            ]
        except (KeyError, IndexError, ValueError, TypeError) as exc:
            raise ModelInvalidResponseError(
                f"provider {self.provider} returned an unparseable response",
                details={"provider": self.provider},
            ) from exc

        finish_reason = str(choice.get("finish_reason", "stop"))
        if finish_reason == "tool_calls":
            finish_reason = "tool_use"  # normalized to the WEFT vocabulary
        return ModelResponse(
            content=message.get("content"),
            tool_calls=tool_calls,
            usage=Usage(
                prompt_tokens=int(usage_data.get("prompt_tokens", 0)),
                completion_tokens=int(usage_data.get("completion_tokens", 0)),
            ),
            finish_reason=finish_reason,
            provider=self.provider,
            model=str(data.get("model", request.model)),
            latency_ms=round((time.perf_counter() - started) * 1000, 3),
            raw={"finish_reason": finish_reason},
        )
