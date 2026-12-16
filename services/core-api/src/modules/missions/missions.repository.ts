import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { MissionPlanStage, MissionPlanProgress } from '@weft/shared-types';
import { MISSION_PLAN_STAGES } from '@weft/shared-types';
import { STORE, type TenantStore } from '../../repositories/store.symbol';
import type { ListQuery } from '../../repositories/store';
import type { PageRequest, PageResult } from '../../common/pagination';
import { decodeCursor, encodeCursor } from '../../common/pagination';

export interface MissionRecord {
  id: string;
  organizationId: string;
  workspaceId: string;
  versionId: string;
  objective: string;
  desiredOutputs: string[];
  constraints: string[];
  availableSources: string[];
  allowedToolIds: string[];
  budget: { amountUsd: number; currency: 'USD'; deadlineMinutes?: number };
  riskProfile: 'low' | 'medium' | 'high';
  approvalRequirements: { required: boolean; requiredApprovals: number; roles: string[] };
  executionMode: 'simulation' | 'prepared' | 'authorized';
  ownerId: string;
  version: number;
  state: 'draft' | 'planned' | 'archived';
  revision: number;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  plan?: MissionPlanRecord;
}

export interface MissionVersionRecord {
  id: string;
  organizationId: string;
  missionId: string;
  version: number;
  contentHash?: string;
  createdBy: string;
  createdAt: string;
  spec: Pick<
    MissionRecord,
    'objective' | 'desiredOutputs' | 'constraints' | 'availableSources' | 'allowedToolIds' | 'budget' | 'riskProfile' | 'approvalRequirements' | 'executionMode'
  >;
}

export interface MissionPlanRecord {
  missionVersionId: string;
  stage: MissionPlanStage;
  stageIndex: number;
  stageCount: number;
  createdAt: string;
  proposal: {
    summary: string;
    agentRoles: string[];
    toolIds: string[];
    stages: Array<{ stage: MissionPlanStage; message: string }>;
    executionMode: MissionRecord['executionMode'];
    estimatedBudgetUsd: number;
    approvalRequired: boolean;
  };
}

@Injectable()
export class MissionsRepository {
  constructor(@Inject(STORE) private readonly store: TenantStore) {}

  async insert(record: MissionRecord): Promise<MissionRecord> {
    await this.store.put('missions', record);
    return record;
  }

  async find(id: string, organizationId: string): Promise<MissionRecord | null> {
    return this.store.get<MissionRecord>('missions', id, organizationId);
  }

  async findAny(id: string): Promise<MissionRecord | null> {
    return this.store.getAny<MissionRecord>('missions', id);
  }

  async patch(id: string, organizationId: string, patch: Partial<MissionRecord>): Promise<MissionRecord | null> {
    const updated = await this.store.patch('missions', id, organizationId, patch as Record<string, unknown>);
    return updated ? this.find(id, organizationId) : null;
  }

  async list(organizationId: string, request: PageRequest & { filters?: ListQuery['filters'] }): Promise<PageResult<MissionRecord>> {
    const afterId = decodeCursor(request.cursor);
    const rows = await this.store.list<MissionRecord>('missions', {
      organizationId,
      afterId,
      limit: request.limit + 1,
      filters: request.filters,
      search: request.search,
      searchField: 'objective',
    });
    const hasMore = rows.length > request.limit;
    const items = hasMore ? rows.slice(0, request.limit) : rows;
    const last = items.length > 0 ? items[items.length - 1]!.id : undefined;
    return { items, hasMore, ...(hasMore && last ? { nextCursor: encodeCursor(last) } : {}) };
  }

  async insertVersion(record: MissionVersionRecord): Promise<MissionVersionRecord> {
    // content_hash is NOT NULL in the physical schema (0001); derive it from
    // the spec here so every caller stays correct on Postgres too.
    record.contentHash ??= createHash('sha256').update(JSON.stringify(record.spec)).digest('hex');
    await this.store.put('mission_versions', record);
    return record;
  }

  async listVersions(missionId: string, organizationId: string): Promise<MissionVersionRecord[]> {
    return this.store.list<MissionVersionRecord>('mission_versions', {
      organizationId,
      filters: { missionId },
      limit: 500,
      order: 'desc',
    });
  }
}

/** Builds the deterministic 7-stage plan proposal for a mission. */
export function buildMissionPlan(mission: MissionRecord, now = new Date()): MissionPlanRecord {
  const roleByKeyword: Array<[RegExp, string]> = [
    [/secur|incident|vulnerab|breach/i, 'security_investigation'],
    [/code|repo|pull|review/i, 'code_review'],
    [/research|evidence|source/i, 'research'],
    [/document|extract|ingest/i, 'extraction'],
    [/complian|policy|governance/i, 'verification'],
    [/report|summary|brief/i, 'reporting'],
    [/triage|route|support/i, 'routing'],
  ];
  const roles = new Set<string>();
  for (const [pattern, role] of roleByKeyword) {
    if (pattern.test(mission.objective)) roles.add(role);
  }
  for (const role of ['analysis', 'verification']) roles.add(role);
  if (mission.approvalRequirements.required) roles.add('verification');

  const stages = MISSION_PLAN_STAGES.map((stage, index) => ({
    stage,
    message: STAGE_MESSAGES[index] ?? `Stage ${index + 1}`,
  }));

  return {
    missionVersionId: mission.versionId,
    stage: MISSION_PLAN_STAGES[MISSION_PLAN_STAGES.length - 1]!,
    stageIndex: MISSION_PLAN_STAGES.length - 1,
    stageCount: MISSION_PLAN_STAGES.length,
    createdAt: now.toISOString(),
    proposal: {
      summary: `Planned workflow proposal for mission ${mission.id}: ${mission.desiredOutputs.length} outputs from ${roles.size} agent roles.`,
      agentRoles: [...roles],
      toolIds: mission.allowedToolIds,
      stages,
      executionMode: mission.executionMode,
      estimatedBudgetUsd: Math.min(mission.budget.amountUsd, Math.max(1, Math.round(mission.budget.amountUsd * 0.6 * 100) / 100)),
      approvalRequired: mission.approvalRequirements.required,
    },
  };
}

const STAGE_MESSAGES: string[] = [
  'Objective parsed into desired outputs and constraints',
  'Capabilities required by the objective identified',
  'Tools resolved against the organization allowlist',
  'Agent roles assigned for each capability',
  'Dependencies and data flow established',
  'Governance: execution level, budget and approvals applied',
  'Proposal validated against the workflow validator',
];

export function planProgressOf(mission: MissionRecord): MissionPlanProgress {
  const plan = mission.plan;
  if (!plan) {
    return {
      missionVersionId: mission.versionId,
      stage: 'interpreting_objective',
      stageIndex: 0,
      stageCount: MISSION_PLAN_STAGES.length,
      message: 'Plan not yet generated',
      updatedAt: mission.updatedAt,
    };
  }
  return {
    missionVersionId: plan.missionVersionId,
    stage: plan.stage,
    stageIndex: plan.stageIndex,
    stageCount: plan.stageCount,
    message: plan.proposal.summary,
    updatedAt: plan.createdAt,
  };
}
