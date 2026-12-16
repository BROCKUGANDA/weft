import { Inject, Injectable } from '@nestjs/common';
import type { ContextDocument, ContextSource, MemoryRecord } from '@weft/shared-types';
import { STORE, type TenantStore } from '../../repositories/store.symbol';
import type { ListQuery } from '../../repositories/store';
import type { PageRequest, PageResult } from '../../common/pagination';
import { decodeCursor, encodeCursor } from '../../common/pagination';

export interface ContextSourceRecord extends ContextSource {
  id: string;
  organizationId: string;
}

export interface ContextDocumentRecord extends ContextDocument {
  id: string;
  organizationId: string;
}

export interface ChunkRecord {
  id: string;
  organizationId: string;
  workspaceId: string;
  sourceId: string;
  documentId: string;
  chunkIndex: number;
  content: string;
}

export interface MemoryRecordRecord extends MemoryRecord {
  id: string;
  organizationId: string;
}

@Injectable()
export class ContextRepository {
  constructor(@Inject(STORE) private readonly store: TenantStore) {}

  // ------------------------------------------------------------------ sources

  async insertSource(record: ContextSourceRecord): Promise<ContextSourceRecord> {
    await this.store.put('context_sources', record);
    return record;
  }

  async findSource(id: string, organizationId: string): Promise<ContextSourceRecord | null> {
    return this.store.get<ContextSourceRecord>('context_sources', id, organizationId);
  }

  async findAnySource(id: string): Promise<ContextSourceRecord | null> {
    return this.store.getAny<ContextSourceRecord>('context_sources', id);
  }

  async patchSource(id: string, organizationId: string, patch: Partial<ContextSourceRecord>): Promise<ContextSourceRecord | null> {
    const updated = await this.store.patch('context_sources', id, organizationId, patch as Record<string, unknown>);
    return updated ? this.findSource(id, organizationId) : null;
  }

  async removeSource(id: string, organizationId: string): Promise<boolean> {
    return this.store.remove('context_sources', id, organizationId);
  }

  async listSources(organizationId: string, request: PageRequest & { filters?: ListQuery['filters'] }): Promise<PageResult<ContextSourceRecord>> {
    const afterId = decodeCursor(request.cursor);
    const rows = await this.store.list<ContextSourceRecord>('context_sources', {
      organizationId,
      afterId,
      limit: request.limit + 1,
      filters: request.filters,
      search: request.search,
      searchField: 'name',
    });
    const hasMore = rows.length > request.limit;
    const items = hasMore ? rows.slice(0, request.limit) : rows;
    const last = items.length > 0 ? items[items.length - 1]!.id : undefined;
    return { items, hasMore, ...(hasMore && last ? { nextCursor: encodeCursor(last) } : {}) };
  }

  // ---------------------------------------------------------------- documents

  async insertDocument(record: ContextDocumentRecord): Promise<ContextDocumentRecord> {
    await this.store.put('context_documents', record);
    return record;
  }

  async findDocument(id: string, organizationId: string): Promise<ContextDocumentRecord | null> {
    return this.store.get<ContextDocumentRecord>('context_documents', id, organizationId);
  }

  async listDocuments(sourceId: string, organizationId: string, request: PageRequest): Promise<PageResult<ContextDocumentRecord>> {
    const afterId = decodeCursor(request.cursor);
    const rows = await this.store.list<ContextDocumentRecord>('context_documents', {
      organizationId,
      afterId,
      limit: request.limit + 1,
      filters: { sourceId },
    });
    const hasMore = rows.length > request.limit;
    const items = hasMore ? rows.slice(0, request.limit) : rows;
    const last = items.length > 0 ? items[items.length - 1]!.id : undefined;
    return { items, hasMore, ...(hasMore && last ? { nextCursor: encodeCursor(last) } : {}) };
  }

  async deleteDocumentsForSource(sourceId: string, organizationId: string): Promise<number> {
    const documents = await this.store.list<ContextDocumentRecord>('context_documents', {
      organizationId,
      filters: { sourceId },
      limit: 10000,
    });
    for (const document of documents) {
      await this.store.remove('context_documents', document.id, organizationId);
    }
    return documents.length;
  }

  // ------------------------------------------------------------------- chunks

  async insertChunk(record: ChunkRecord): Promise<ChunkRecord> {
    await this.store.put('context_chunks', record);
    return record;
  }

  async listChunksBySource(sourceId: string, organizationId: string, limit = 5000): Promise<ChunkRecord[]> {
    return this.store.list<ChunkRecord>('context_chunks', {
      organizationId,
      filters: { sourceId },
      limit,
    });
  }

  async deleteChunksForSource(sourceId: string, organizationId: string): Promise<number> {
    const chunks = await this.listChunksBySource(sourceId, organizationId);
    for (const chunk of chunks) {
      await this.store.remove('context_chunks', chunk.id, organizationId);
    }
    return chunks.length;
  }

  // ------------------------------------------------------------------- memory

  async insertMemory(record: MemoryRecordRecord): Promise<MemoryRecordRecord> {
    await this.store.put('memory_records', record);
    return record;
  }

  async listMemory(organizationId: string, request: PageRequest & { filters?: ListQuery['filters'] }): Promise<PageResult<MemoryRecordRecord>> {
    const afterId = decodeCursor(request.cursor);
    const rows = await this.store.list<MemoryRecordRecord>('memory_records', {
      organizationId,
      afterId,
      limit: request.limit + 1,
      filters: request.filters,
    });
    const hasMore = rows.length > request.limit;
    const items = hasMore ? rows.slice(0, request.limit) : rows;
    const last = items.length > 0 ? items[items.length - 1]!.id : undefined;
    return { items, hasMore, ...(hasMore && last ? { nextCursor: encodeCursor(last) } : {}) };
  }

  async removeMemory(id: string, organizationId: string): Promise<boolean> {
    return this.store.remove('memory_records', id, organizationId);
  }
}
