"""Context retrieval: BM25-ish lexical scoring with authorization filters.

Authorization is enforced at retrieval time (product rule: retrieved content
from another organization is impossible) — documents scoped to another
organization or workspace are filtered before scoring, no matter the query.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import TYPE_CHECKING

from agent_runtime.context.chunking import Chunk, chunk_documents, content_terms

if TYPE_CHECKING:
    from agent_runtime.tools.base import Document


@dataclass
class RetrievalScope:
    """Tenant boundary for a retrieval; enforced, never advisory."""

    organization_id: str
    workspace_id: str = ""
    allowed_source_ids: list[str] | None = None
    min_quality: float = 0.0
    max_age_days: float | None = None


@dataclass
class ScoredChunk:
    chunk: Chunk
    score: float


class ContextRetriever:
    K1 = 1.4
    B = 0.75

    def retrieve(
        self,
        query: str,
        documents: list[Document],
        scope: RetrievalScope,
        max_chunks: int = 6,
        size_words: int = 140,
        overlap_words: int = 30,
    ) -> list[ScoredChunk]:
        authorized = [d for d in documents if self._is_authorized(d, scope)]
        chunks = chunk_documents(authorized, size_words=size_words, overlap_words=overlap_words)
        if not chunks or not query:
            return []

        query_terms = content_terms(query)
        if not query_terms:
            return []

        df: dict[str, int] = {}
        chunk_terms = [content_terms(c.text) for c in chunks]
        for terms in chunk_terms:
            for term in set(terms):
                df[term] = df.get(term, 0) + 1

        total = len(chunks)
        avg_len = sum(len(terms) for terms in chunk_terms) / total
        scored: list[ScoredChunk] = []
        for chunk, terms in zip(chunks, chunk_terms, strict=False):
            tf: dict[str, int] = {}
            for term in terms:
                tf[term] = tf.get(term, 0) + 1
            score = 0.0
            for term in query_terms:
                if term not in tf:
                    continue
                idf = math.log(1 + (total - df[term] + 0.5) / (df[term] + 0.5))
                freq = tf[term]
                denom = freq + self.K1 * (1 - self.B + self.B * len(terms) / max(avg_len, 1.0))
                score += idf * (freq * (self.K1 + 1)) / denom
            if score > 0:
                scored.append(ScoredChunk(chunk=chunk, score=score))

        scored.sort(key=lambda hit: (-hit.score, hit.chunk.document_id, hit.chunk.index))
        if not scored:
            return []
        top_score = scored[0].score
        for hit in scored:
            hit.score = hit.score / top_score if top_score > 0 else 0.0
        return scored[: max_chunks]

    # -- authorization & quality filters --------------------------------------

    def _is_authorized(self, document: Document, scope: RetrievalScope) -> bool:
        """Hard tenant filter: cross-organization access is impossible here.

        Fail-closed workspace rule: a document scoped to specific workspaces
        requires the scope's workspace to be one of them (an empty scope
        workspace denies); a document with no workspace ids is org-global.
        """
        if document.organization_id != scope.organization_id:
            return False
        if document.workspace_ids and scope.workspace_id not in document.workspace_ids:
            return False
        if scope.allowed_source_ids is not None and document.id not in scope.allowed_source_ids:
            return False
        if document.quality < scope.min_quality:
            return False
        if scope.max_age_days is not None and document.created_at:
            created = _parse_iso(document.created_at)
            if created is not None:
                age_days = (datetime.now(UTC) - created).total_seconds() / 86400.0
                if age_days > scope.max_age_days:
                    return False
        return True


def _parse_iso(value: str) -> datetime | None:
    try:
        normalized = value.replace("Z", "+00:00")
        parsed = datetime.fromisoformat(normalized)
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=UTC)
        return parsed
    except ValueError:
        return None
