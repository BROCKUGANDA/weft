"""Safe JSON path extraction. No eval, no code execution — ever."""

from __future__ import annotations

import re
from typing import Any

from agent_runtime.errors import ToolExecutionError
from agent_runtime.tools.base import BuiltinTool, ToolContext

_TOKEN_RE = re.compile(r"\.([A-Za-z_][A-Za-z0-9_-]*)|\[(\d+)\]|^([A-Za-z_][A-Za-z0-9_-]*)")


def parse_path(path: str) -> list[str | int]:
    """Parse ``a.b[0].c`` into ``["a", "b", 0, "c"]``. Rejects anything else."""
    tokens: list[str | int] = []
    value = path.strip()
    position = 0
    while position < len(value):
        match = _TOKEN_RE.match(value, position)
        if not match:
            raise ToolExecutionError(f"unsupported path syntax at position {position}")
        if match.group(2) is not None:
            tokens.append(int(match.group(2)))
        else:
            tokens.append(match.group(1) or match.group(3))
        position = match.end()
    return tokens


def extract(data: Any, path: str) -> Any:
    current = data
    for token in parse_path(path):
        if isinstance(token, int):
            if not isinstance(current, list) or token >= len(current):
                raise KeyError(path)
            current = current[token]
        else:
            if not isinstance(current, dict) or token not in current:
                raise KeyError(path)
            current = current[token]
    return current


class JsonQueryTool(BuiltinTool):
    tool_id = "json_query"

    async def run(self, tool_input: dict[str, Any], ctx: ToolContext) -> dict[str, Any]:
        data = tool_input.get("data")
        path = str(tool_input.get("path", ""))
        if not path:
            raise ToolExecutionError("path is required")
        try:
            value = extract(data, path)
        except KeyError:
            raise ToolExecutionError(f"path {path!r} not found in data") from None
        return {"value": value, "path": path}
