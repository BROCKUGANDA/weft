import { Inject, Injectable } from '@nestjs/common';
import type { CollaboratorPresence } from '@weft/shared-types';
import { ulid } from '../../common/ulid';
import { WeftException } from '../../common/weft-error';
import { STORE, type TenantStore } from '../../repositories/store.symbol';

export interface CollaborationSessionRecord {
  id: string;
  organizationId: string;
  workspaceId: string;
  name: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  /** Server-assigned monotonic revision; writes with stale baseRevision conflict. */
  revision: number;
  presence: CollaboratorPresence[];
}

export interface CommentRecord {
  id: string;
  organizationId: string;
  sessionId: string;
  authorId: string;
  body: string;
  nodeId?: string;
  edgeId?: string;
  createdAt: string;
  resolvedAt?: string;
  idempotencyKey?: string;
}

export interface AnnotationRecord {
  id: string;
  organizationId: string;
  sessionId: string;
  authorId: string;
  nodeId: string;
  position: { x: number; y: number; z: number };
  body: string;
  createdAt: string;
  idempotencyKey?: string;
}

export interface SyncConflictRecord {
  id: string;
  organizationId: string;
  sessionId: string;
  resourceType: 'comment' | 'annotation' | 'session';
  resourceId: string;
  clientRevision: number;
  serverRevision: number;
  state: 'open' | 'resolved';
  proposedBy: string;
  createdAt: string;
  resolvedAt?: string;
  resolvedBy?: string;
  resolution?: 'accept_local' | 'accept_remote' | 'merge';
}

@Injectable()
export class CollaborationRepository {
  constructor(@Inject(STORE) private readonly store: TenantStore) {}

  async insertSession(record: CollaborationSessionRecord): Promise<CollaborationSessionRecord> {
    await this.store.put('collaboration_sessions', record);
    return record;
  }

  async findSession(id: string, organizationId: string): Promise<CollaborationSessionRecord | null> {
    return this.store.get<CollaborationSessionRecord>('collaboration_sessions', id, organizationId);
  }

  async findAnySession(id: string): Promise<CollaborationSessionRecord | null> {
    return this.store.getAny<CollaborationSessionRecord>('collaboration_sessions', id);
  }

  async patchSession(id: string, organizationId: string, patch: Partial<CollaborationSessionRecord>): Promise<CollaborationSessionRecord | null> {
    const updated = await this.store.patch('collaboration_sessions', id, organizationId, patch as Record<string, unknown>);
    return updated ? this.findSession(id, organizationId) : null;
  }

  async insertComment(record: CommentRecord): Promise<CommentRecord> {
    await this.store.put('comments', record);
    return record;
  }

  async findCommentByIdempotencyKey(sessionId: string, organizationId: string, key: string): Promise<CommentRecord | null> {
    const rows = await this.store.list<CommentRecord>('comments', {
      organizationId,
      filters: { sessionId },
      limit: 500,
    });
    return rows.find((row) => row.idempotencyKey === key) ?? null;
  }

  async insertAnnotation(record: AnnotationRecord): Promise<AnnotationRecord> {
    await this.store.put('annotations', record);
    return record;
  }

  async findAnnotationByIdempotencyKey(sessionId: string, organizationId: string, key: string): Promise<AnnotationRecord | null> {
    const rows = await this.store.list<AnnotationRecord>('annotations', {
      organizationId,
      filters: { sessionId },
      limit: 500,
    });
    return rows.find((row) => row.idempotencyKey === key) ?? null;
  }

  async insertConflict(record: SyncConflictRecord): Promise<SyncConflictRecord> {
    await this.store.put('sync_conflicts', record);
    return record;
  }

  async findConflict(id: string, organizationId: string): Promise<SyncConflictRecord | null> {
    return this.store.get<SyncConflictRecord>('sync_conflicts', id, organizationId);
  }

  async listConflicts(sessionId: string, organizationId: string): Promise<SyncConflictRecord[]> {
    return this.store.list<SyncConflictRecord>('sync_conflicts', {
      organizationId,
      filters: { sessionId },
      limit: 500,
      order: 'desc',
    });
  }

  async patchConflict(id: string, organizationId: string, patch: Partial<SyncConflictRecord>): Promise<SyncConflictRecord | null> {
    const updated = await this.store.patch('sync_conflicts', id, organizationId, patch as Record<string, unknown>);
    return updated ? this.findConflict(id, organizationId) : null;
  }

  newSessionId(): string {
    return `collab_${ulid()}`;
  }
}
