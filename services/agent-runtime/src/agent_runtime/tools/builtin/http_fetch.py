"""Egress-restricted HTTP fetch: allowlist, size cap, content-type check.

Fails closed: with an empty allowlist no outbound request is ever attempted.
"""

from __future__ import annotations

from typing import Any
from urllib.parse import urlparse

import httpx

from agent_runtime.errors import ToolExecutionError
from agent_runtime.tools.base import BuiltinTool, ToolContext

_ALLOWED_CONTENT_TYPES = ("application/json", "text/plain", "text/markdown", "text/csv")
_DEFAULT_MAX_BYTES = 1_048_576


class HttpFetchTool(BuiltinTool):
    tool_id = "http_fetch"

    async def run(self, tool_input: dict[str, Any], ctx: ToolContext) -> dict[str, Any]:
        url = str(tool_input.get("url", ""))
        parsed = urlparse(url)
        if parsed.scheme not in ("http", "https") or not parsed.hostname:
            raise ToolExecutionError("url must be an absolute http(s) URL")

        allowlist = [str(h).lower() for h in ctx.security.get("egress_allowlist", [])]
        host = parsed.hostname.lower()
        if not any(host == entry or host.endswith(f".{entry}") for entry in allowlist):
            raise ToolExecutionError(
                f"egress to host {host!r} is denied: not in the egress allowlist",
                code="WEFT-POLICY-001",
                details={"host": host, "allowlist_size": len(allowlist)},
            )

        max_bytes = int(ctx.security.get("max_response_bytes", _DEFAULT_MAX_BYTES) or _DEFAULT_MAX_BYTES)
        allowed_types = tuple(ctx.security.get("allowed_content_types", _ALLOWED_CONTENT_TYPES))

        try:
            async with httpx.AsyncClient(timeout=10.0, follow_redirects=False) as client:
                response = await client.get(url)
        except httpx.HTTPError as exc:
            raise ToolExecutionError(f"fetch failed: {type(exc).__name__}") from exc

        content_type = response.headers.get("content-type", "").split(";")[0].strip().lower()
        if allowed_types and content_type not in allowed_types:
            raise ToolExecutionError(
                f"content-type {content_type!r} is not permitted", details={"content_type": content_type}
            )
        body = response.content[: max_bytes + 1]
        if len(response.content) > max_bytes:
            raise ToolExecutionError(f"response exceeds size cap of {max_bytes} bytes")

        return {
            "status": response.status_code,
            "content_type": content_type,
            "byte_size": len(response.content),
            "text": body.decode("utf-8", errors="replace"),
            "url": url,
        }
