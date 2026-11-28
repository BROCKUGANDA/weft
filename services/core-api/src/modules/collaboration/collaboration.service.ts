import { Injectable } from '@nestjs/common';
import { WeftException } from '../../common/weft-error';
import { ulid } from '../../common/ulid';
import {
  CollaborationRepository,
  type AnnotationRecord,
  type CollaborationSessionRecord,
  type CommentRecord,
} from './collaboration.repository';

export interface SessionInput {
  workspaceId?: string;
  name?: string;
}

export interface CommentInput {
  body: string;
  nodeId?: string;
  edgeId?: string;
  idempotencyKey?: string;
}

export interface AnnotationInput {
  nodeId: string;
  position: { x: number; y: number; z: number };
  body: string;
  idempotencyKey?: string;
}

/**
 * Collaboration is server-authoritative: presence and revisions live here,
 * never in a client. Stale writes are rejected with WEFT-SYNC-001 rather than
 * silently overwriting a newer state.
 */
@Injectable()
export class CollaborationService {
  constructor(private readonly repository: CollaborationRepository) {}

  async createSession(
    tenant: { organizationId: string; userId: string; workspaceId?: string },
    input: SessionInput,
  ): Promise<CollaborationSessionRecord> {
    const now = new Date().toISOString();
    return this.repository.insertSession({
      id: this.repository.newSessionId(),
      organizationId: tenant.organizationId,
      workspaceId: input.workspaceId ?? tenant.workspaceId ?? 'wsp_00000000000000000000000000',
      name: input.name ?? 'WEFT workspace session',
      createdBy: tenant.userId,
      createdAt: now,
      updatedAt: now,
      revision: 1,
      presence: [],
    });
  }

  async getSession(organizationId: string, sessionId: string): Promise<CollaborationSessionRecord> {
    const session = await this.repository.findSession(sessionId, organizationId);
    if (session) return session;
    const any = await this.repository.findAnySession(sessionId);
    if (any) throw WeftException.crossTenant();
    throw WeftException.notFound(`Collaboration session ${sessionId} not found`);
  }

  async addComment(
    tenant: { organizationId: string; userId: string },
    sessionId: string,
    input: CommentInput,
  ): Promise<CommentRecord> {
    await this.getSession(tenant.organizationId, sessionId);
    if (input.idempotencyKey) {
      const existing = await this.repository.findCommentByIdempotencyKey(
        sessionId,
        tenant.organizationId,
        input.idempotencyKey,
      );
      if (existing) return existing;
    }
    return this.repository.insertComment({
      id: `cmt_${ulid()}`,
      organizationId: tenant.organizationId,
      sessionId,
      authorId: tenant.userId,
      body: input.body,
      ...(input.nodeId ? { nodeId: input.nodeId } : {}),
      ...(input.edgeId ? { edgeId: input.edgeId } : {}),
      createdAt: new Date().toISOString(),
      ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
    });
  }

  async addAnnotation(
    tenant: { organizationId: string; userId: string },
    sessionId: string,
    input: AnnotationInput,
  ): Promise<AnnotationRecord> {
    await this.getSession(tenant.organizationId, sessionId);
    if (input.idempotencyKey) {
      const existing = await this.repository.findAnnotationByIdempotencyKey(
        sessionId,
        tenant.organizationId,
        input.idempotencyKey,
      );
      if (existing) return existing;
    }
    return this.repository.insertAnnotation({
      id: `anno_${ulid()}`,
      organizationId: tenant.organizationId,
      sessionId,
      authorId: tenant.userId,
      nodeId: input.nodeId,
      position: input.position,
      body: input.body,
      createdAt: new Date().toISOString(),
      ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
    });
  }

  async listConflicts(organizationId: string, sessionId: string) {
    await this.getSession(organizationId, sessionId);
    return this.repository.listConflicts(sessionId, organizationId);
  }

  async resolveConflict(
    tenant: { organizationId: string; userId: string },
    conflictId: string,
    resolution: 'accept_local' | 'accept_remote' | 'merge',
    baseRevision?: number,
  ) {
    const conflict = await this.repository.findConflict(conflictId, tenant.organizationId);
    if (!conflict) throw WeftException.notFound(`Conflict ${conflictId} not found`);
    const session = await this.getSession(tenant.organizationId, conflict.sessionId);
    if (baseRevision !== undefined && baseRevision < session.revision) {
      throw new WeftException({
        code: 'WEFT-SYNC-001',
        message: `Stale revision ${baseRevision}; server is at ${session.revision}`,
        recovery: 'Reload the session and re-apply your change',
        details: { baseRevision, serverRevision: session.revision },
      });
    }
    const resolved = await this.repository.patchConflict(conflictId, tenant.organizationId, {
      state: 'resolved',
      resolvedAt: new Date().toISOString(),
      resolvedBy: tenant.userId,
      resolution,
    });
    await this.repository.patchSession(session.id, tenant.organizationId, {
      revision: session.revision + 1,
      updatedAt: new Date().toISOString(),
    });
    return resolved;
  }
}
