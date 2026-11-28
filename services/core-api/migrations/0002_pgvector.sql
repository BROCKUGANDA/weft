-- pgvector-backed knowledge layer.
-- Embeddings are produced by the Python agent runtime and stored here; the
-- API applies tenant filters before any similarity query.

CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS context_chunks (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  document_id TEXT NOT NULL REFERENCES context_documents(id) ON DELETE CASCADE,
  source_id TEXT NOT NULL REFERENCES context_sources(id) ON DELETE CASCADE,
  chunk_index INTEGER NOT NULL,
  content TEXT NOT NULL,
  token_count INTEGER NOT NULL DEFAULT 0,
  quality_score NUMERIC(4,3) NOT NULL DEFAULT 0.5,
  provenance JSONB NOT NULL DEFAULT '{}'::jsonb,
  embedding vector(1536),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (document_id, chunk_index)
);

CREATE INDEX IF NOT EXISTS idx_chunks_org_workspace ON context_chunks(organization_id, workspace_id);
CREATE INDEX IF NOT EXISTS idx_chunks_embedding ON context_chunks
  USING hnsw (embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);

-- Similarity search helper. The organization filter is mandatory: a query
-- without it returns no rows rather than crossing a tenant boundary.
CREATE OR REPLACE FUNCTION weft_match_chunks(
  query_embedding vector(1536),
  p_organization_id TEXT,
  p_workspace_id TEXT,
  match_count INTEGER DEFAULT 12,
  max_age_days INTEGER DEFAULT NULL
)
RETURNS TABLE (
  chunk_id TEXT,
  document_id TEXT,
  content TEXT,
  similarity DOUBLE PRECISION,
  quality_score NUMERIC,
  provenance JSONB
)
LANGUAGE plpgsql
STABLE
AS $$
BEGIN
  IF p_organization_id IS NULL OR p_organization_id = '' THEN
    RETURN;
  END IF;

  RETURN QUERY
    SELECT c.id, c.document_id, c.content,
           1 - (c.embedding <=> query_embedding) AS similarity,
           c.quality_score, c.provenance
    FROM context_chunks c
    WHERE c.organization_id = p_organization_id
      AND (p_workspace_id IS NULL OR c.workspace_id = p_workspace_id)
      AND (max_age_days IS NULL OR c.created_at > now() - (max_age_days || ' days')::interval)
    ORDER BY c.embedding <=> query_embedding
    LIMIT match_count;
END;
$$;

-- Lexical fallback for deployments without an embedding provider.
CREATE INDEX IF NOT EXISTS idx_chunks_lexical ON context_chunks
  USING gin (to_tsvector('english', content));
