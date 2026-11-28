import { Inject, Injectable } from '@nestjs/common';
import type { AgentTemplate } from '@weft/shared-types';
import { STORE, type TenantStore } from '../../repositories/store.symbol';
import type { PageRequest, PageResult } from '../../common/pagination';
import { decodeCursor, encodeCursor } from '../../common/pagination';
import { deterministicUlidSuffix, ulid } from '../../common/ulid';
import { builtinTemplates, contentHashOf } from './agent-templates.data';

export interface AgentTemplateRecord extends AgentTemplate {
  organizationId: string;
  createdAt: string;
  createdBy?: string;
}

const TEMPLATE_NAMESPACE = 'weft-builtin-agent';

/** Stable per-org id for a built-in template. */
function builtinTemplateId(role: string): string {
  return `tpl_${deterministicUlidSuffix(TEMPLATE_NAMESPACE, role)}`;
}

@Injectable()
export class AgentTemplatesService {
  constructor(@Inject(STORE) private readonly store: TenantStore) {}

  /** Seeds the 12 built-ins once per organization (idempotent by id). */
  async ensureBuiltins(organizationId: string): Promise<void> {
    for (const template of builtinTemplates()) {
      const id = builtinTemplateId(template.role);
      const existing = await this.store.get<AgentTemplateRecord>('agent_templates', id);
      if (existing) continue;
      await this.store.put('agent_templates', {
        ...template,
        id,
        organizationId,
        createdAt: new Date().toISOString(),
      } satisfies AgentTemplateRecord);
    }
  }

  async list(organizationId: string, page: PageRequest): Promise<PageResult<AgentTemplateRecord>> {
    await this.ensureBuiltins(organizationId);
    const afterId = decodeCursor(page.cursor);
    const rows = await this.store.list<AgentTemplateRecord>('agent_templates', {
      organizationId: '*',
      afterId,
      limit: page.limit + 1,
      search: page.search,
      searchField: 'name',
    });
    const scoped = rows.filter((r) => r.organizationId === '*' || r.organizationId === organizationId);
    const hasMore = scoped.length > page.limit;
    const items = hasMore ? scoped.slice(0, page.limit) : scoped;
    const last = items.length > 0 ? items[items.length - 1]!.id : undefined;
    return { items, hasMore, ...(hasMore && last ? { nextCursor: encodeCursor(last) } : {}) };
  }

  async create(
    organizationId: string,
    input: { name: string; role: string; description?: string; config: AgentTemplate['config']; userId: string },
  ): Promise<AgentTemplateRecord> {
    const record: AgentTemplateRecord = {
      id: `tpl_${ulid()}`,
      organizationId,
      name: input.name,
      role: input.role as AgentTemplate['role'],
      description: input.description ?? '',
      config: input.config,
      version: 1,
      published: true,
      author: input.userId,
      source: 'organization',
      contentHash: contentHashOf(input.config),
      createdAt: new Date().toISOString(),
      createdBy: input.userId,
    };
    await this.store.put('agent_templates', record);
    return record;
  }
}
