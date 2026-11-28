"""Read-only reader for the INCIDENT WEAVE demo dataset (fixtures)."""

from __future__ import annotations

from typing import Any

from agent_runtime.errors import ToolExecutionError
from agent_runtime.tools.base import BuiltinTool, ToolContext


class IncidentFixtureTool(BuiltinTool):
    tool_id = "incident_fixture"
    #: dataset name resolved against the fixtures directory at runtime
    dataset = "incident_weave"

    def __init__(self, load_fixture: Any | None = None) -> None:
        self._load_fixture = load_fixture

    def _documents(self, ctx: ToolContext) -> list[dict[str, Any]]:
        loader = self._load_fixture
        if loader is None:
            loader = ctx.metadata.get("load_fixture")
        if loader is None:
            raise ToolExecutionError("no fixture loader bound to context")
        data = loader(self.dataset)
        return list(data.get("documents", []))

    async def run(self, tool_input: dict[str, Any], ctx: ToolContext) -> dict[str, Any]:
        documents = self._documents(ctx)
        query = str(tool_input.get("query", "")).strip().lower()
        limit = int(tool_input.get("max_documents", 10) or 10)
        selected: list[dict[str, Any]] = []
        for document in documents:
            text = str(document.get("text", ""))
            title = str(document.get("title", ""))
            if query and query not in text.lower() and query not in title.lower():
                continue
            selected.append(
                {
                    "key": document.get("key", ""),
                    "title": title,
                    "text": text,
                    "quality": document.get("quality", 1.0),
                    "created_at": document.get("created_at", ""),
                }
            )
            if len(selected) >= limit:
                break
        return {"documents": selected, "total": len(selected), "dataset": self.dataset}
