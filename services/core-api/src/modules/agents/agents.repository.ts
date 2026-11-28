import { Inject, Injectable } from '@nestjs/common';
import type { Agent, AgentVersion, ReliabilityMetrics } from '@weft/shared-types';
import { STORE, type TenantStore } from '../../repositories/store.symbol';
import type { ListQuery } from '../../repositories/store';
import type { PageRequest, PageResult } from '../../common/pagination';
import { decodeCursor, encodeCursor } from '../../common/pagination';

export interface AgentRecord extends Agent {
  id: string;
  organizationId: string;
}

export interface AgentVersionRecord extends AgentVersion {
  id: string;
  organizationId: string;
}

export interface AgentRunLite {
  id: string;
  organizationId: string;
  runId: string;
  agentId: string;
  state: string;
  startedAt?: string;
  endedAt?: string;
  costUsd: number;
  tokens: number;
}

@Injectable()
export class AgentsRepository {
  constructor(@Inject(STORE) private readonly store: TenantStore) {}

  async insertAgent(record: AgentRecord): Promise<AgentRecord> {
    await this.store.put('agents', record);
    return record;
  }

  async findAgent(id: string, organizationId: string): Promise<AgentRecord | null> {
    return this.store.get<AgentRecord>('agents', id, organizationId);
  }

  async findAnyAgent(id: string): Promise<AgentRecord | null> {
    return this.store.getAny<AgentRecord>('agents', id);
  }

  async patchAgent(id: string, organizationId: string, patch: Partial<AgentRecord>): Promise<AgentRecord | null> {
    const updated = await this.store.patch('agents', id, organizationId, patch as Record<string, unknown>);
    return updated ? this.findAgent(id, organizationId) : null;
  }

  async listAgents(organizationId: string, request: PageRequest & { filters?: ListQuery['filters'] }): Promise<PageResult<AgentRecord>> {
    const afterId = decodeCursor(request.cursor);
    const rows = await this.store.list<AgentRecord>('agents', {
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

  async insertVersion(record: AgentVersionRecord): Promise<AgentVersionRecord> {
    await this.store.put('agent_versions', record);
    return record;
  }

  async findVersion(id: string, organizationId: string): Promise<AgentVersionRecord | null> {
    return this.store.get<AgentVersionRecord>('agent_versions', id, organizationId);
  }

  async findAnyVersion(id: string): Promise<AgentVersionRecord | null> {
    return this.store.getAny<AgentVersionRecord>('agent_versions', id);
  }

  async patchVersion(id: string, organizationId: string, patch: Partial<AgentVersionRecord>): Promise<AgentVersionRecord | null> {
    const updated = await this.store.patch('agent_versions', id, organizationId, patch as Record<string, unknown>);
    return updated ? this.findVersion(id, organizationId) : null;
  }

  async listVersions(agentId: string, organizationId: string, request: PageRequest): Promise<PageResult<AgentVersionRecord>> {
    const afterId = decodeCursor(request.cursor);
    const rows = await this.store.list<AgentVersionRecord>('agent_versions', {
      organizationId,
      afterId,
      limit: request.limit + 1,
      filters: { agentId },
      order: 'desc',
    });
    const hasMore = rows.length > request.limit;
    const items = hasMore ? rows.slice(0, request.limit) : rows;
    const last = items.length > 0 ? items[items.length - 1]!.id : undefined;
    return { items, hasMore, ...(hasMore && last ? { nextCursor: encodeCursor(last) } : {}) };
  }

  async listCurrentVersions(organizationId: string): Promise<AgentVersionRecord[]> {
    const agents = await this.store.list<AgentRecord>('agents', { organizationId, limit: 1000 });
    const versionIds = agents.map((a) => a.currentVersionId).filter((id): id is string => Boolean(id));
    const versions: AgentVersionRecord[] = [];
    for (const id of versionIds) {
      const version = await this.store.get<AgentVersionRecord>('agent_versions', id, organizationId);
      if (version) versions.push(version);
    }
    return versions;
  }

  async listAgentRuns(organizationId: string, agentId: string, limit = 500): Promise<AgentRunLite[]> {
    return this.store.list<AgentRunLite>('agent_runs', {
      organizationId,
      filters: { agentId },
      limit,
      order: 'desc',
    });
  }
}
