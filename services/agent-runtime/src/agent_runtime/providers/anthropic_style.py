"""Anthropic-style messages adapter (``/v1/messages``, x-api-key header)."""

from __future__ import annotations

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


class AnthropicStyleAdapter:
    """Talks to Anthropic-style ``/v1/messages`` endpoints."""

    VERSION_HEADER = "anthropic-version"

    def __init__(self, provider_name: str, base_url: str, auth_env: str | None) -> None:
        self.provider = provider_name
        self.base_url = base_url.rstrip("/") if base_url else "https://api.anthropic.com"
        self.auth_env = auth_env

    def _headers(self) -> dict[str, str]:
        secret = os.environ.get(self.auth_env or "", "")
        if not secret:
            raise ProviderUnavailableError(
                f"missing credential in environment variable {self.auth_env}",
                details={"provider": self.provider, "auth_env": self.auth_env},
            )
        return {"x-api-key": secret, self.VERSION_HEADER: "2023-06-01", "Content-Type": "application/json"}

    def _payload(self, request: ModelRequest) -> dict[str, Any]:
        system_parts = [m.content for m in request.messages if m.role == "system"]
        messages: list[dict[str, Any]] = []
        for message in request.messages:
            if message.role == "system":
                continue
            if message.role == "tool":
                messages.append(
                    {
                        "role": "user",
                        "content": [
                            {
                                "type": "tool_result",
                                "tool_use_id": message.tool_call_id or message.name or "",
                                "content": message.content,
                            }
                        ],
                    }
                )
            else:
                messages.append({"role": message.role, "content": message.content})

        payload: dict[str, Any] = {
            "model": request.model,
            "max_tokens": request.max_output_tokens or 4096,
            "messages": messages,
        }
        if system_parts:
            payload["system"] = "\n\n".join(system_parts)
        if request.temperature is not None:
            payload["temperature"] = request.temperature
        if request.tools:
            payload["tools"] = [
                {"name": t.name, "description": t.description, "input_schema": t.parameters} for t in request.tools
            ]
        if request.stop_sequences:
            payload["stop_sequences"] = request.stop_sequences
        return payload

    async def complete(self, request: ModelRequest) -> ModelResponse:
        headers = self._headers()
        url = f"{self.base_url}/v1/messages"
        started = time.perf_counter()
        try:
            async with httpx.AsyncClient(timeout=request.timeout_s) as client:
                response = await client.post(url, json=self._payload(request), headers=headers)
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
            content_parts = [b for b in data.get("content", []) if isinstance(b, dict)]
            text = "".join(b.get("text", "") for b in content_parts if b.get("type") == "text")
            tool_calls = [
                ToolCallRequest(
                    call_id=str(b["id"]),
                    name=str(b["name"]),
                    arguments=dict(b.get("input") or {}),
                )
                for b in content_parts
                if b.get("type") == "tool_use"
            ]
            usage_data = data.get("usage", {})
            usage = Usage(
                prompt_tokens=int(usage_data.get("input_tokens", 0)),
                completion_tokens=int(usage_data.get("output_tokens", 0)),
            )
            stop_reason = str(data.get("stop_reason", "end_turn"))
        except (KeyError, TypeError, ValueError) as exc:
            raise ModelInvalidResponseError(
                f"provider {self.provider} returned an unparseable response",
                details={"provider": self.provider},
            ) from exc

        return ModelResponse(
            content=text or None,
            tool_calls=tool_calls,
            usage=usage,
            finish_reason="tool_use" if tool_calls else stop_reason,
            provider=self.provider,
            model=str(data.get("model", request.model)),
            latency_ms=round((time.perf_counter() - started) * 1000, 3),
            raw={"stop_reason": stop_reason},
        )
