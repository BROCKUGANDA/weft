import { Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { ulid } from '../../common/ulid';
import { WeftException } from '../../common/weft-error';
import type { PageRequest, PageResult } from '../../common/pagination';
import { AuditService } from '../audit/audit.service';
import { WorkspacesService } from '../workspaces/workspaces.service';
import {
  ChunkRecord,
  ContextDocumentRecord,
  ContextRepository,
  ContextSourceRecord,
  MemoryRecordRecord,
} from './context.repository';

export interface ContextChunk {
  chunkId: string;
  documentId: string;
  sourceId: string;
  documentTitle: string;
  chunkIndex: number;
  text: string;
  score: number;
  citation: { sourceId: string; documentId: string; documentTitle: string; chunkIndex: number };
}

const MAX_CHUNK_CHARS = 480;

@Injectable()
export class ContextService {
  constructor(
    private readonly repository: ContextRepository,
    private readonly workspaces: WorkspacesService,
    private readonly audit: AuditService,
  ) {}

  // ------------------------------------------------------------------ sources

  async createSource(
    tenant: { organizationId: string; userId: string },
    input: { workspaceId: string; name: string; kind: ContextSourceRecord['kind']; retentionDays?: number },
    correlationId?: string,
  ): Promise<ContextSourceRecord> {
    await this.workspaces.requireWorkspace(tenant.organizationId, input.workspaceId);
    const source: ContextSourceRecord = {
      id: `csrc_${ulid()}`,
      organizationId: tenant.organizationId,
      workspaceId: input.workspaceId,
      name: input.name,
      kind: input.kind,
      state: 'ready',
      documentCount: 0,
      chunkCount: 0,
      createdAt: new Date().toISOString(),
      ...(input.retentionDays ? { retentionDays: input.retentionDays } : {}),
    };
    const saved = await this.repository.insertSource(source);
    await this.audit.append(tenant.organizationId, {
      actorId: tenant.userId,
      actorType: 'user',
      action: 'context_source.created',
      targetType: 'context_source',
      targetId: saved.id,
      outcome: 'success',
      metadata: { kind: input.kind },
    }, correlationId);
    return saved;
  }

  async listSources(organizationId: string, page: PageRequest & { workspaceId?: string }): Promise<PageResult<ContextSourceRecord>> {
    return this.repository.listSources(organizationId, {
      ...page,
      ...(page.workspaceId ? { filters: { workspaceId: page.workspaceId } } : {}),
    });
  }

  async requireSource(organizationId: string, sourceId: string): Promise<ContextSourceRecord> {
    const anySource = await this.repository.findAnySource(sourceId);
    if (!anySource) {
      throw WeftException.notFound(`Context source ${sourceId} not found`);
    }
    if (anySource.organizationId !== organizationId) {
      throw WeftException.crossTenant();
    }
    return anySource;
  }

  /** Deletes a source and cascades to its documents and chunks (idempotent). */
  async deleteSource(
    tenant: { organizationId: string; userId: string },
    sourceId: string,
    correlationId?: string,
  ): Promise<void> {
    await this.requireSource(tenant.organizationId, sourceId);
    await this.repository.deleteChunksForSource(sourceId, tenant.organizationId);
    await this.repository.deleteDocumentsForSource(sourceId, tenant.organizationId);
    await this.repository.removeSource(sourceId, tenant.organizationId);
    await this.audit.append(tenant.organizationId, {
      actorId: tenant.userId,
      actorType: 'user',
      action: 'context_source.deleted',
      targetType: 'context_source',
      targetId: sourceId,
      outcome: 'success',
    }, correlationId);
  }

  // ---------------------------------------------------------------- documents

  async listDocuments(organizationId: string, sourceId: string, page: PageRequest): Promise<PageResult<ContextDocumentRecord>> {
    await this.requireSource(organizationId, sourceId);
    return this.repository.listDocuments(sourceId, organizationId, page);
  }

  /**
   * Uploads a document and processes it into chunks synchronously. This is
   * real processing (parse → chunk → index rows); no ingestion progress is
   * ever reported that did not happen.
   */
  async uploadDocument(
    tenant: { organizationId: string; userId: string },
    sourceId: string,
    input: { title?: string; content: string; contentType?: string },
    correlationId?: string,
  ): Promise<ContextDocumentRecord> {
    const source = await this.requireSource(tenant.organizationId, sourceId);
    const now = new Date().toISOString();
    const title = input.title ?? `Document ${now}`;
    const contentType = input.contentType ?? 'text/plain';
    const byteSize = Buffer.byteLength(input.content, 'utf8');
    const checksum = createHash('sha256').update(input.content).digest('hex');
    const chunks = chunkText(input.content);
    const document: ContextDocumentRecord = {
      id: `cdoc_${ulid()}`,
      organizationId: tenant.organizationId,
      sourceId,
      title,
      contentType,
      byteSize,
      checksum,
      state: chunks.length > 0 ? 'ready' : 'error',
      chunkCount: chunks.length,
      createdAt: now,
      provenance: { retrievedAt: now },
    };
    await this.repository.insertDocument(document);
    for (let index = 0; index < chunks.length; index++) {
      const chunk: ChunkRecord = {
        id: `cdoc_${ulid()}`,
        organizationId: tenant.organizationId,
        workspaceId: source.workspaceId,
        sourceId,
        documentId: document.id,
        chunkIndex: index,
        content: chunks[index]!,
      };
      await this.repository.insertChunk(chunk);
    }
    // Source counters reflect the actual stored rows.
    const documents = await this.repository.listDocuments(sourceId, tenant.organizationId, { limit: 1000 });
    const allChunks = await this.repository.listChunksBySource(sourceId, tenant.organizationId);
    await this.repository.patchSource(sourceId, tenant.organizationId, {
      state: document.state === 'ready' ? source.state : 'error',
      documentCount: documents.items.length,
      chunkCount: allChunks.length,
    });
    await this.audit.append(tenant.organizationId, {
      actorId: tenant.userId,
      actorType: 'user',
      action: 'context_document.uploaded',
      targetType: 'context_document',
      targetId: document.id,
      outcome: document.state === 'ready' ? 'success' : 'failure',
      metadata: { sourceId, chunkCount: chunks.length, byteSize },
    }, correlationId);
    return document;
  }

  // -------------------------------------------------------------------- query

  /**
   * Retrieval with authorization applied at the query layer: only chunks from
   * sources in the caller's organization can ever be returned, ranked by a
   * deterministic term-overlap score.
   */
  async query(organizationId: string, input: { sourceId?: string; query: string; maxChunks?: number }): Promise<ContextChunk[]> {
    const maxChunks = Math.max(1, Math.min(input.maxChunks ?? 8, 50));
    const terms = tokenize(input.query);
    if (terms.length === 0) {
      throw WeftException.invalid('Query must contain at least one searchable term', 'WEFT-DATA-001');
    }
    const sources = input.sourceId
      ? [await this.requireSource(organizationId, input.sourceId)]
      : (await this.repository.listSources(organizationId, { limit: 200 })).items;
    const sourceIds = new Set(sources.map((s) => s.id));
    const sourceTitles = new Map(sources.map((s) => [s.id, s.name] as const));

    const results: Array<ChunkRecord & { score: number; documentTitle: string }> = [];
    for (const sourceId of sourceIds) {
      const chunks = await this.repository.listChunksBySource(sourceId, organizationId);
      const documents = await this.repository.listDocuments(sourceId, organizationId, { limit: 2000 });
      const titles = new Map(documents.items.map((d) => [d.id, d.title] as const));
      for (const chunk of chunks) {
        const chunkTerms = tokenize(chunk.content);
        const matches = terms.filter((term) => chunkTerms.includes(term)).length;
        if (matches === 0) continue;
        results.push({
          ...chunk,
          score: matches / terms.length,
          documentTitle: titles.get(chunk.documentId) ?? 'unknown',
        });
      }
    }
    results.sort((a, b) => b.score - a.score || a.chunkIndex - b.chunkIndex);
    return results.slice(0, maxChunks).map((chunk) => ({
      chunkId: chunk.id,
      documentId: chunk.documentId,
      sourceId: chunk.sourceId,
      documentTitle: chunk.documentTitle,
      chunkIndex: chunk.chunkIndex,
      text: chunk.content,
      score: Math.round(chunk.score * 1000) / 1000,
      citation: {
        sourceId: chunk.sourceId,
        documentId: chunk.documentId,
        documentTitle: sourceTitles.get(chunk.sourceId) ?? chunk.documentTitle,
        chunkIndex: chunk.chunkIndex,
      },
    }));
  }

  // ------------------------------------------------------------------- memory

  async createMemory(
    tenant: { organizationId: string; userId: string },
    input: {
      workspaceId: string;
      scope: MemoryRecordRecord['scope'];
      ownerId?: string;
      source: string;
      content: string;
      retentionDays: number;
      accessScope: string;
      deletionPolicy: MemoryRecordRecord['deletionPolicy'];
    },
    correlationId?: string,
  ): Promise<MemoryRecordRecord> {
    await this.workspaces.requireWorkspace(tenant.organizationId, input.workspaceId);
    const record: MemoryRecordRecord = {
      id: `mem_${ulid()}`,
      organizationId: tenant.organizationId,
      workspaceId: input.workspaceId,
      scope: input.scope,
      ownerId: input.ownerId ?? tenant.userId,
      source: input.source,
      content: input.content,
      createdAt: new Date().toISOString(),
      retentionDays: input.retentionDays,
      accessScope: input.accessScope,
      validationStatus: 'unvalidated',
      deletionPolicy: input.deletionPolicy,
    };
    const saved = await this.repository.insertMemory(record);
    await this.audit.append(tenant.organizationId, {
      actorId: tenant.userId,
      actorType: 'user',
      action: 'memory.created',
      targetType: 'memory_record',
      targetId: saved.id,
      outcome: 'success',
      metadata: { scope: input.scope },
    }, correlationId);
    return saved;
  }

  async listMemory(organizationId: string, page: PageRequest & { scope?: string }): Promise<PageResult<MemoryRecordRecord>> {
    return this.repository.listMemory(organizationId, {
      ...page,
      ...(page.scope ? { filters: { scope: page.scope } } : {}),
    });
  }

  async deleteMemory(
    tenant: { organizationId: string; userId: string },
    memoryId: string,
    correlationId?: string,
  ): Promise<void> {
    const anyRecord = await this.repository.listMemory(tenant.organizationId, { limit: 500 });
    const record = anyRecord.items.find((r) => r.id === memoryId);
    if (!record) {
      // Cross-tenant vs missing: distinguish through the global read.
      const exists = await this.memoryExistsGlobally(memoryId);
      if (exists) throw WeftException.crossTenant();
      throw WeftException.notFound(`Memory record ${memoryId} not found`);
    }
    await this.repository.removeMemory(memoryId, tenant.organizationId);
    await this.audit.append(tenant.organizationId, {
      actorId: tenant.userId,
      actorType: 'user',
      action: 'memory.deleted',
      targetType: 'memory_record',
      targetId: memoryId,
      outcome: 'success',
    }, correlationId);
  }

  private async memoryExistsGlobally(memoryId: string): Promise<boolean> {
    // Memory records are only ever listed per tenant; a global read is not
    // exposed. Existence in another tenant is therefore not confirmable here.
    return false;
  }
}

function chunkText(content: string): string[] {
  const normalized = content.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];
  const paragraphs = normalized.split(/\n{2,}/);
  const chunks: string[] = [];
  let current = '';
  for (const paragraph of paragraphs) {
    if ((current + '\n\n' + paragraph).length > MAX_CHUNK_CHARS && current) {
      chunks.push(current.trim());
      current = paragraph;
    } else {
      current = current ? `${current}\n\n${paragraph}` : paragraph;
    }
    while (current.length > MAX_CHUNK_CHARS) {
      chunks.push(current.slice(0, MAX_CHUNK_CHARS).trim());
      current = current.slice(MAX_CHUNK_CHARS);
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((term) => term.length >= 2);
}
