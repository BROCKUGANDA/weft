import { Inject, Injectable } from '@nestjs/common';
import { STORE, type TenantStore } from '../../repositories/store.symbol';
import { createHash } from 'node:crypto';
import { ulid } from '../../common/ulid';
import type { PageRequest, PageResult } from '../../common/pagination';
import { decodeCursor, encodeCursor } from '../../common/pagination';
import type { MissionTemplateDefinition } from './mission-templates.data';

export interface MissionTemplateRecord {
  id: string;
  organizationId: string;
  name: string;
  category: string;
  description: string;
  version: number;
  published: boolean;
  author: string;
  source: 'weft_builtin' | 'organization' | 'marketplace' | 'user';
  contentHash: string;
  template: MissionTemplateDefinition['template'];
  createdAt: string;
  createdBy?: string;
}

/** Stable pseudo-ULID for the built-in templates so they seed exactly once per organization. */
function builtinId(key: string): string {
  return `mtpl_${createHash('sha256').update(`weft-builtin-mission:${key}`).digest('hex').toUpperCase().slice(0, 26)}`;
}

@Injectable()
export class MissionTemplatesService {
  constructor(
    @Inject(STORE) private readonly store: TenantStore,
    private readonly builtins: readonly MissionTemplateDefinition[],
  ) {}

  /** Idempotently materializes the built-in templates for an organization. */
  async ensureBuiltins(organizationId: string): Promise<void> {
    for (const builtin of this.builtins) {
      const id = builtinId(builtin.key);
      const existing = await this.store.get('mission_templates', id);
      if (existing) continue;
      await this.store.put('mission_templates', {
        id,
        organizationId,
        name: builtin.name,
        category: builtin.category,
        description: builtin.description,
        version: 1,
        published: true,
        author: 'weft',
        source: 'weft_builtin' as const,
        contentHash: this.hash(builtin),
        template: builtin.template,
        createdAt: new Date().toISOString(),
      } satisfies MissionTemplateRecord);
    }
  }

  async list(organizationId: string, page: PageRequest): Promise<PageResult<MissionTemplateRecord>> {
    await this.ensureBuiltins(organizationId);
    const afterId = decodeCursor(page.cursor);
    const rows = await this.store.list<MissionTemplateRecord>('mission_templates', {
      organizationId: '*',
      afterId,
      limit: page.limit + 1,
      search: page.search,
      searchField: 'name',
    });
    // Built-ins are stored per organization; global ('*') rows are shared.
    const scoped = rows.filter((r) => r.organizationId === '*' || r.organizationId === organizationId);
    const hasMore = scoped.length > page.limit;
    const items = hasMore ? scoped.slice(0, page.limit) : scoped;
    const last = items.length > 0 ? items[items.length - 1]!.id : undefined;
    return { items, hasMore, ...(hasMore && last ? { nextCursor: encodeCursor(last) } : {}) };
  }

  async create(
    organizationId: string,
    input: { name: string; description?: string; category?: string; template: MissionTemplateDefinition['template']; userId: string },
  ): Promise<MissionTemplateRecord> {
    const record: MissionTemplateRecord = {
      id: `mtpl_${ulid()}`,
      organizationId,
      name: input.name,
      category: input.category ?? 'custom',
      description: input.description ?? '',
      version: 1,
      published: true,
      author: input.userId,
      source: 'organization',
      contentHash: this.hash(input.template),
      template: input.template,
      createdAt: new Date().toISOString(),
      createdBy: input.userId,
    };
    await this.store.put('mission_templates', record);
    return record;
  }

  private hash(value: unknown): string {
    return createHash('sha256').update(JSON.stringify(value)).digest('hex');
  }
}
