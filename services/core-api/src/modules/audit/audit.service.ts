import { Injectable } from '@nestjs/common';
import { redactSecrets } from '../../common/logger';
import { ulid } from '../../common/ulid';
import type { PageRequest, PageResult } from '../../common/pagination';
import { AuditRepository, type AuditEventRecord } from './audit.repository';

export interface AuditAppendInput {
  actorId: string;
  actorType: AuditEventRecord['actorType'];
  action: string;
  targetType: string;
  targetId: string;
  outcome: AuditEventRecord['outcome'];
  metadata?: Record<string, unknown>;
}

export type AuditListQuery = PageRequest & {
  filters?: Record<string, string | number | boolean | null | undefined>;
};

/**
 * Append-only audit trail for every consequential action. Metadata is
 * redacted before persistence (secrets, tokens, credentials never land in the
 * audit log, even though the log itself is immutable).
 */
@Injectable()
export class AuditService {
  constructor(private readonly repository: AuditRepository) {}

  async append(
    organizationId: string,
    input: AuditAppendInput,
    correlationId?: string,
  ): Promise<AuditEventRecord> {
    return this.repository.append({
      id: `aud_${ulid()}`,
      organizationId,
      actorId: input.actorId,
      actorType: input.actorType,
      action: input.action,
      targetType: input.targetType,
      targetId: input.targetId,
      outcome: input.outcome,
      occurredAt: new Date().toISOString(),
      ...(correlationId ? { correlationId } : {}),
      ...(input.metadata ? { metadata: redactSecrets(input.metadata) as Record<string, unknown> } : {}),
    });
  }

  async list(organizationId: string, request: AuditListQuery): Promise<PageResult<AuditEventRecord>> {
    return this.repository.list(organizationId, request);
  }

  async export(
    organizationId: string,
  ): Promise<{ organizationId: string; exportedAt: string; events: AuditEventRecord[] }> {
    const events = await this.repository.exportAll(organizationId);
    return {
      organizationId,
      exportedAt: new Date().toISOString(),
      events: events.map((event) => ({
        ...event,
        ...(event.metadata ? { metadata: redactSecrets(event.metadata) as Record<string, unknown> } : {}),
      })),
    };
  }

  /** Denies direct writes through the service surface — the trail is append-only. */
  static assertAppendOnlyPath(): void {
    // Deliberate: mutation methods intentionally do not exist on this class.
  }
}
