import { Injectable } from '@nestjs/common';
import type { z } from 'zod';
import type { MissionPlanProgress } from '@weft/shared-types';
import type { missionSpecSchema } from '@weft/validation-schemas';
import { ulid } from '../../common/ulid';
import { WeftException } from '../../common/weft-error';
import type { PageRequest, PageResult } from '../../common/pagination';
import { AuditService } from '../audit/audit.service';
import { WorkspacesService } from '../workspaces/workspaces.service';
import {
  buildMissionPlan,
  MissionsRepository,
  MissionPlanRecord,
  MissionRecord,
  MissionVersionRecord,
  planProgressOf,
} from './missions.repository';

type MissionSpecInput = z.infer<typeof missionSpecSchema>;

export interface MissionPlanDto {
  missionId: string;
  missionVersionId: string;
  stage: MissionPlanRecord['stage'];
  stageIndex: number;
  stageCount: number;
  proposal: MissionPlanRecord['proposal'];
}

@Injectable()
export class MissionsService {
  constructor(
    private readonly repository: MissionsRepository,
    private readonly workspaces: WorkspacesService,
    private readonly audit: AuditService,
  ) {}

  async create(
    tenant: { organizationId: string; userId: string },
    spec: MissionSpecInput,
    correlationId?: string,
  ): Promise<MissionRecord> {
    // Workspace existence and tenancy are checked here (the tenant guard also
    // resolves the org from this workspace, but the explicit check documents it).
    await this.workspaces.requireWorkspace(tenant.organizationId, spec.workspaceId);
    const now = new Date().toISOString();
    const missionId = `mis_${ulid()}`;
    const versionId = `misv_${ulid()}`;
    const mission: MissionRecord = {
      id: missionId,
      organizationId: tenant.organizationId,
      workspaceId: spec.workspaceId,
      versionId,
      objective: spec.objective,
      desiredOutputs: spec.desiredOutputs,
      constraints: spec.constraints,
      availableSources: spec.availableSources,
      allowedToolIds: spec.allowedToolIds,
      budget: spec.budget,
      riskProfile: spec.riskProfile,
      approvalRequirements: spec.approvalRequirements,
      executionMode: spec.executionMode,
      ownerId: tenant.userId,
      version: 1,
      state: 'draft',
      revision: 1,
      createdAt: now,
      updatedAt: now,
      createdBy: tenant.userId,
    };
    await this.repository.insert(mission);
    await this.repository.insertVersion({
      id: versionId,
      organizationId: tenant.organizationId,
      missionId,
      version: 1,
      createdBy: tenant.userId,
      createdAt: now,
      spec: {
        objective: spec.objective,
        desiredOutputs: spec.desiredOutputs,
        constraints: spec.constraints,
        availableSources: spec.availableSources,
        allowedToolIds: spec.allowedToolIds,
        budget: spec.budget,
        riskProfile: spec.riskProfile,
        approvalRequirements: spec.approvalRequirements,
        executionMode: spec.executionMode,
      },
    });
    await this.audit.append(tenant.organizationId, {
      actorId: tenant.userId,
      actorType: 'user',
      action: 'mission.created',
      targetType: 'mission',
      targetId: missionId,
      outcome: 'success',
      metadata: { workspaceId: spec.workspaceId, versionId },
    }, correlationId);
    return mission;
  }

  async get(organizationId: string, missionId: string): Promise<MissionRecord> {
    const anyMission = await this.repository.findAny(missionId);
    if (!anyMission) {
      throw WeftException.notFound(`Mission ${missionId} not found`);
    }
    if (anyMission.organizationId !== organizationId) {
      throw WeftException.crossTenant();
    }
    return anyMission;
  }

  async list(organizationId: string, page: PageRequest & { filters?: Record<string, string> }): Promise<PageResult<MissionRecord>> {
    return this.repository.list(organizationId, page);
  }

  async update(
    tenant: { organizationId: string; userId: string },
    missionId: string,
    patch: Partial<MissionSpecInput>,
    correlationId?: string,
  ): Promise<MissionRecord> {
    const current = await this.get(tenant.organizationId, missionId);
    const nextVersion = current.version + 1;
    const versionId = `misv_${ulid()}`;
    const merged = {
      objective: patch.objective ?? current.objective,
      desiredOutputs: patch.desiredOutputs ?? current.desiredOutputs,
      constraints: patch.constraints ?? current.constraints,
      availableSources: patch.availableSources ?? current.availableSources,
      allowedToolIds: patch.allowedToolIds ?? current.allowedToolIds,
      budget: patch.budget ?? current.budget,
      riskProfile: patch.riskProfile ?? current.riskProfile,
      approvalRequirements: patch.approvalRequirements ?? current.approvalRequirements,
      executionMode: patch.executionMode ?? current.executionMode,
      ...(patch.workspaceId ? { workspaceId: patch.workspaceId } : {}),
    };
    const updated = await this.repository.patch(missionId, tenant.organizationId, {
      ...merged,
      versionId,
      version: nextVersion,
      revision: current.revision + 1,
      updatedAt: new Date().toISOString(),
    });
    if (!updated) {
      throw WeftException.notFound(`Mission ${missionId} not found`);
    }
    await this.repository.insertVersion({
      id: versionId,
      organizationId: tenant.organizationId,
      missionId,
      version: nextVersion,
      createdBy: tenant.userId,
      createdAt: updated.updatedAt,
      spec: {
        objective: merged.objective,
        desiredOutputs: merged.desiredOutputs,
        constraints: merged.constraints,
        availableSources: merged.availableSources,
        allowedToolIds: merged.allowedToolIds,
        budget: merged.budget,
        riskProfile: merged.riskProfile,
        approvalRequirements: merged.approvalRequirements,
        executionMode: merged.executionMode,
      },
    });
    await this.audit.append(tenant.organizationId, {
      actorId: tenant.userId,
      actorType: 'user',
      action: 'mission.updated',
      targetType: 'mission',
      targetId: missionId,
      outcome: 'success',
      metadata: { versionId, version: nextVersion },
    }, correlationId);
    return updated;
  }

  async plan(
    tenant: { organizationId: string; userId: string },
    missionId: string,
    correlationId?: string,
  ): Promise<{ mission: MissionRecord; plan: MissionPlanDto }> {
    const mission = await this.get(tenant.organizationId, missionId);
    const plan = buildMissionPlan(mission);
    const updated = await this.repository.patch(missionId, tenant.organizationId, {
      plan,
      state: 'planned',
      updatedAt: new Date().toISOString(),
    });
    if (!updated) {
      throw WeftException.notFound(`Mission ${missionId} not found`);
    }
    await this.audit.append(tenant.organizationId, {
      actorId: tenant.userId,
      actorType: 'user',
      action: 'mission.plan_generated',
      targetType: 'mission',
      targetId: missionId,
      outcome: 'success',
      metadata: { missionVersionId: plan.missionVersionId, stageCount: plan.stageCount },
    }, correlationId);
    return {
      mission: updated,
      plan: {
        missionId: updated.id,
        missionVersionId: plan.missionVersionId,
        stage: plan.stage,
        stageIndex: plan.stageIndex,
        stageCount: plan.stageCount,
        proposal: plan.proposal,
      },
    };
  }

  async planProgress(organizationId: string, missionId: string): Promise<MissionPlanProgress> {
    const mission = await this.get(organizationId, missionId);
    return planProgressOf(mission);
  }
}
