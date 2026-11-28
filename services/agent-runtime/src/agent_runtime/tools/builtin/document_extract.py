"""Text extraction for text/markdown/json/csv fixture content."""

from __future__ import annotations

import base64
import csv
import io
import json
from typing import Any

from agent_runtime.errors import ToolExecutionError
from agent_runtime.tools.base import BuiltinTool, ToolContext

_SUPPORTED = ("text/plain", "text/markdown", "application/json", "text/csv")


class DocumentExtractTool(BuiltinTool):
    tool_id = "document_extract"

    async def run(self, tool_input: dict[str, Any], ctx: ToolContext) -> dict[str, Any]:
        content = str(tool_input.get("content", ""))
        content_type = str(tool_input.get("content_type", "text/plain"))
        encoding = str(tool_input.get("encoding", "utf-8"))
        if content_type not in _SUPPORTED:
            raise ToolExecutionError(
                f"unsupported content_type {content_type!r}", details={"supported": list(_SUPPORTED)}
            )
        if encoding == "base64":
            try:
                raw = base64.b64decode(content, validate=True)
                content = raw.decode("utf-8")
            except (ValueError, UnicodeDecodeError) as exc:
                raise ToolExecutionError("invalid base64 payload") from exc
        elif encoding != "utf-8":
            raise ToolExecutionError(f"unsupported encoding {encoding!r}")

        if content_type == "application/json":
            try:
                parsed = json.loads(content)
            except ValueError as exc:
                raise ToolExecutionError("invalid json payload") from exc
            text = json.dumps(parsed, indent=2, sort_keys=True, ensure_ascii=True)
            structure = "json"
            record_count = len(parsed) if isinstance(parsed, list) else len(parsed or {})
        elif content_type == "text/csv":
            reader = csv.reader(io.StringIO(content))
            rows = [row for row in reader if row]
            text = "\n".join(",".join(row) for row in rows)
            structure = "csv"
            record_count = max(len(rows) - 1, 0) if rows else 0
        else:
            text = " ".join(content.split())
            structure = "markdown" if content_type == "text/markdown" else "text"
            record_count = 0

        return {"text": text, "format": structure, "record_count": record_count, "byte_size": len(content.encode("utf-8"))}
