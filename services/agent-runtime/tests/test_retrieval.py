"""Context retrieval tests: chunking, ranking, authorization and quality filters."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

import pytest

from agent_runtime.context.chunking import chunk_text
from agent_runtime.context.retrieval import RetrievalScope
from agent_runtime.tools.base import Document
from conftest import ORG_ID, OTHER_ORG_ID, WORKSPACE_ID


def scope(**overrides) -> RetrievalScope:
    defaults = dict(organization_id=ORG_ID, workspace_id=WORKSPACE_ID)
    defaults.update(overrides)
    return RetrievalScope(**defaults)


class TestChunking:
    def test_word_window_with_overlap(self):
        text = " ".join(f"word{i}" for i in range(400))
        chunks = chunk_text(text, size_words=100, overlap_words=20)
        assert len(chunks) >= 4
        # consecutive chunks overlap: chunk 1 starts inside chunk 0's window
        chunk0_words = chunks[0].split()
        chunk1_head = chunks[1].split()[:5]
        assert all(word in chunk0_words for word in chunk1_head)

    def test_short_text_single_chunk(self):
        assert chunk_text("only a few words", size_words=100, overlap_words=20) == ["only a few words"]

    def test_rejects_invalid_parameters(self):
        with pytest.raises(ValueError):
            chunk_text("x", size_words=10, overlap_words=10)


class TestRanking:
    def test_relevant_document_ranks_first(self, retriever):
        freight = Document(
            id="cdoc_freight", organization_id=ORG_ID, title="Freight operations",
            text="The freight schedule slipped because of a customs delay at the border crossing. "
                 "Freight delay notices were sent to all customers.",
            quality=0.9,
        )
        coffee = Document(
            id="cdoc_coffee", organization_id=ORG_ID, title="Office notes",
            text="The coffee machine on floor two was repaired. Coffee beans restocked for the kitchen.",
            quality=0.9,
        )
        hits = retriever.retrieve("freight customs delay", [freight, coffee], scope())
        assert hits and hits[0].chunk.document_id == "cdoc_freight"

    def test_scores_normalized_to_one(self, retriever, corpus_documents):
        hits = retriever.retrieve("failover completed audit trail", corpus_documents, scope())
        assert hits, "expected hits in the fixture corpus"
        assert hits[0].score == pytest.approx(1.0)
        assert all(0 < hit.score <= 1.0 for hit in hits)


class TestAuthorizationFilters:
    def test_cross_organization_documents_never_returned(self, retriever, corpus_documents):
        foreign = Document(
            id="cdoc_foreign", organization_id=OTHER_ORG_ID,
            title="Failover completed audit trail of another org",
            text="failover completed audit trail secrets of the other organization",
            quality=1.0,
        )
        hits = retriever.retrieve("failover completed audit trail", corpus_documents + [foreign], scope())
        assert hits, "expected own-org hits"
        assert all(hit.chunk.organization_id == ORG_ID for hit in hits)
        assert all(hit.chunk.document_id != "cdoc_foreign" for hit in hits)

    def test_workspace_scoping(self, retriever, corpus_documents):
        for document in corpus_documents:
            document.workspace_ids = ["wsp_other"]
        hits = retriever.retrieve("failover audit", corpus_documents, scope(workspace_id=WORKSPACE_ID))
        assert hits == []

    def test_workspace_scoped_document_denied_for_empty_scope_workspace(self, retriever):
        scoped = Document(
            id="cdoc_scoped", organization_id=ORG_ID,
            title="Failover audit scoped record",
            text="failover completed audit trail scoped to one workspace",
            quality=1.0, workspace_ids=[WORKSPACE_ID],
        )
        hits = retriever.retrieve("failover audit", [scoped], scope(workspace_id=""))
        assert hits == []

    def test_org_global_document_allowed_for_empty_scope_workspace(self, retriever):
        global_doc = Document(
            id="cdoc_global", organization_id=ORG_ID,
            title="Failover audit global record",
            text="failover completed audit trail visible org wide",
            quality=1.0, workspace_ids=[],
        )
        hits = retriever.retrieve("failover audit", [global_doc], scope(workspace_id=""))
        assert hits

    def test_workspace_member_document_allowed(self, retriever):
        scoped = Document(
            id="cdoc_member", organization_id=ORG_ID,
            title="Failover audit member record",
            text="failover completed audit trail for this workspace",
            quality=1.0, workspace_ids=[WORKSPACE_ID],
        )
        hits = retriever.retrieve("failover audit", [scoped], scope(workspace_id=WORKSPACE_ID))
        assert hits

    def test_quality_floor(self, retriever, corpus_documents):
        for document in corpus_documents:
            document.quality = 0.1
        hits = retriever.retrieve("failover audit", corpus_documents, scope(min_quality=0.5))
        assert hits == []

    def test_freshness_filter(self, retriever):
        stale = Document(
            id="cdoc_stale", organization_id=ORG_ID, title="Ancient failover audit record",
            text="failover completed audit trail from long ago",
            quality=1.0,
            created_at=(datetime.now(UTC) - timedelta(days=400)).isoformat().replace("+00:00", "Z"),
        )
        hits = retriever.retrieve("failover audit", [stale], scope(max_age_days=365))
        assert hits == []
