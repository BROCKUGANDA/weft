"""Retrieval over the run's org-scoped corpus (ToolContext.documents)."""

from __future__ import annotations

from typing import Any

from agent_runtime.context.retrieval import ContextRetriever, RetrievalScope
from agent_runtime.errors import ToolExecutionError
from agent_runtime.tools.base import BuiltinTool, ToolContext


class KnowledgeSearchTool(BuiltinTool):
    tool_id = "knowledge_search"

    async def run(self, tool_input: dict[str, Any], ctx: ToolContext) -> dict[str, Any]:
        query = str(tool_input.get("query", "")).strip()
        if not query:
            raise ToolExecutionError("query is required")
        top_k = int(tool_input.get("top_k", 5) or 5)
        if not ctx.documents:
            return {"results": [], "corpus_size": 0}

        retriever = ContextRetriever()
        scope = RetrievalScope(
            organization_id=ctx.organization_id,
            workspace_id=ctx.workspace_id,
            min_quality=float(ctx.security.get("retrieval_min_quality", 0.0)),
        )
        scored = retriever.retrieve(query=query, documents=ctx.documents, scope=scope, max_chunks=top_k)
        return {
            "results": [
                {
                    "document_id": hit.chunk.document_id,
                    "chunk_index": hit.chunk.index,
                    "title": hit.chunk.title,
                    "score": round(hit.score, 4),
                    "snippet": hit.chunk.text,
                }
                for hit in scored
            ],
            "corpus_size": len(ctx.documents),
        }
