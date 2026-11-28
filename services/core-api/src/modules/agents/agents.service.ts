import { Inject, Injectable } from '@nestjs/common';
import type { AgentConfig, ReliabilityMetrics, ValidationReport } from '@weft/shared-types';
import { agentConfigSchema } from '@weft/validation-schemas';
import type { z } from 'zod';
import { ulid } from '../../common/ulid';
import { WeftException } from '../../common/weft-error';
import type { PageRequest, PageResult } from '../../common/pagination';
import { STORE, type TenantStore } from '../../repositories/store.symbol';
import { AuditService } from '../audit/audit.service';
import { WorkspacesService } from '../workspaces/workspaces.service';
import { ToolRegistryService } from '../connectors/tool-registry.service';
import { PoliciesService } from '../policies/policies.service';
import { contentHashOf } from './agent-templates.data';
import {
  AgentsRepository,
  AgentRecord,
  AgentVersionRecord,
} from './agents.repository';

type AgentConfigInput = z.infer<typeof agentConfigSchema>;

@Injectable()
export class AgentsService {
  constructor(
    private readonly repository: AgentsRepository,
    @Inject(STORE) private readonly store: TenantStore,
    private readonly workspaces: WorkspacesService,
    private readonly tools: ToolRegistryService,
    private readonly policies: PoliciesService,
    private readonly audit: AuditService,
  ) {}

  async list(organizationId: string, page: PageRequest & { role?: string }): Promise<PageResult<AgentRecord>> {
    return this.repository.listAgents(organizationId, { ...page, ...(page.role ? { filters: { role: page.role } } : {}) });
  }

  async create(
    tenant: { organizationId: string; userId: string },
    config: AgentConfigInput & { workspaceId?: string },
    correlationId?: string,
  ): Promise<AgentRecord> {
    const workspaceId = config.workspaceId ?? (await this.requireWorkspaceOf(tenant.organizationId));
    await this.workspaces.requireWorkspace(tenant.organizationId, workspaceId);
    const now = new Date().toISOString();
    const agentId = `agt_${ulid()}`;
    const versionId = `agv_${ulid()}`;
    const parsed = agentConfigSchema.parse(config);
    const agent: AgentRecord = {
      id: agentId,
      organizationId: tenant.organizationId,
      workspaceId,
      name: parsed.name,
      role: parsed.role,
      lifecycleState: 'draft',
      currentVersionId: versionId,
      createdAt: now,
      updatedAt: now,
      createdBy: tenant.userId,
      tags: [],
    };
    await this.repository.insertAgent(agent);
    await this.insertVersion(tenant, agent, parsed, versionId, 1, now, correlationId);
    await this.audit.append(tenant.organizationId, {
      actorId: tenant.userId,
      actorType: 'user',
      action: 'agent.created',
      targetType: 'agent',
      targetId: agentId,
      outcome: 'success',
      metadata: { versionId, role: parsed.role },
    }, correlationId);
    return agent;
  }

  private async insertVersion(
    tenant: { organizationId: string; userId: string },
    agent: AgentRecord,
    config: AgentConfig | AgentConfigInput,
    versionId: string,
    versionNumber: number,
    now: string,
    correlationId?: string,
    notes?: string,
  ): Promise<AgentVersionRecord> {
    const version: AgentVersionRecord = {
      id: versionId,
      organizationId: tenant.organizationId,
      agentId: agent.id,
      version: versionNumber,
      status: 'draft',
      config: config as AgentConfig,
      configHash: contentHashOf(config),
      createdAt: now,
      createdBy: tenant.userId,
      ...(notes ? { notes } : {}),
    };
    return this.repository.insertVersion(version);
  }

  async get(organizationId: string, agentId: string): Promise<{ agent: AgentRecord; version?: AgentVersionRecord }> {
    const anyAgent = await this.repository.findAnyAgent(agentId);
    if (!anyAgent) {
      throw WeftException.notFound(`Agent ${agentId} not found`, 'WEFT-AGENT-002');
    }
    if (anyAgent.organizationId !== organizationId) {
      throw WeftException.crossTenant();
    }
    const version = anyAgent.currentVersionId
      ? (await this.repository.findVersion(anyAgent.currentVersionId, organizationId)) ?? undefined
      : undefined;
    return { agent: anyAgent, ...(version ? { version } : {}) };
  }

  /** PATCH creates a new draft version of the agent (never mutates a published config). */
  async update(
    tenant: { organizationId: string; userId: string },
    agentId: string,
    config: AgentConfigInput,
    correlationId?: string,
  ): Promise<AgentVersionRecord> {
    const { agent } = await this.get(tenant.organizationId, agentId);
    const parsed = agentConfigSchema.parse(config);
    const versions = await this.repository.listVersions(agentId, tenant.organizationId, { limit: 1 });
    const nextNumber = (versions.items[0]?.version ?? 0) + 1;
    const versionId = `agv_${ulid()}`;
    const now = new Date().toISOString();
    const version = await this.insertVersion(tenant, agent, parsed, versionId, nextNumber, now, correlationId, 'Created via PATCH');
    await this.repository.patchAgent(agentId, tenant.organizationId, {
      currentVersionId: versionId,
      lifecycleState: 'configured',
      updatedAt: now,
    });
    await this.audit.append(tenant.organizationId, {
      actorId: tenant.userId,
      actorType: 'user',
      action: 'agent.version_created',
      targetType: 'agent',
      targetId: agentId,
      outcome: 'success',
      metadata: { versionId, version: nextNumber, configHash: version.configHash },
    }, correlationId);
    return version;
  }

  /** Clone preserves full provenance (`clonedFromAgentId` / `clonedFromVersionId`). */
  async clone(
    tenant: { organizationId: string; userId: string },
    agentId: string,
    newName?: string,
    correlationId?: string,
  ): Promise<AgentRecord> {
    const { agent, version } = await this.get(tenant.organizationId, agentId);
    if (!version) {
      throw WeftException.notFound(`Agent ${agentId} has no current version`, 'WEFT-AGENT-002');
    }
    const now = new Date().toISOString();
    const newAgentId = `agt_${ulid()}`;
    const newVersionId = `agv_${ulid()}`;
    const cloned: AgentRecord = {
      ...agent,
      id: newAgentId,
      name: newName ?? `${agent.name} (clone)`,
      lifecycleState: 'draft',
      currentVersionId: newVersionId,
      createdAt: now,
      updatedAt: now,
      createdBy: tenant.userId,
      clonedFromAgentId: agent.id,
      clonedFromVersionId: version.id,
      tags: [...agent.tags, 'cloned'],
    };
    await this.repository.insertAgent(cloned);
    await this.insertVersion(tenant, cloned, version.config, newVersionId, 1, now, correlationId, `Cloned from ${version.id}`);
    await this.audit.append(tenant.organizationId, {
      actorId: tenant.userId,
      actorType: 'user',
      action: 'agent.cloned',
      targetType: 'agent',
      targetId: newAgentId,
      outcome: 'success',
      metadata: { clonedFromAgentId: agent.id, clonedFromVersionId: version.id },
    }, correlationId);
    return cloned;
  }

  /** Agent configuration validation → ValidationReport with canonical codes. */
  async validate(organizationId: string, agentId: string): Promise<ValidationReport> {
    const { agent, version } = await this.get(organizationId, agentId);
    if (!version) {
      throw WeftException.notFound(`Agent ${agentId} has no current version`, 'WEFT-AGENT-002');
    }
    const issues: ValidationReport['issues'] = [];
    const config = version.config;

    // Tool availability + credentials.
    for (const toolId of config.allowedToolIds) {
      const resolved = await this.tools.resolve(toolId, organizationId);
      if (!resolved) {
        issues.push({
          code: 'TOOL_UNAVAILABLE',
          severity: 'error',
          message: `Allowed tool ${toolId} is not available in this organization`,
          nodeId: agent.id as never,
          details: { toolId },
        });
        continue;
      }
      if (resolved.requiresCredential && !(await this.tools.hasCredential(toolId, organizationId))) {
        issues.push({
          code: 'MISSING_CREDENTIAL',
          severity: 'error',
          message: `Tool ${toolId} requires a connector credential`,
          nodeId: agent.id as never,
          details: { toolId },
        });
      }
    }

    // Execute-level grants need explicit tool approval.
    for (const permission of config.dataPermissions) {
      if (permission.maxExecutionLevel === 'execute' && !config.toolPolicy.requireExplicitToolApproval) {
        issues.push({
          code: 'MISSING_PERMISSION',
          severity: 'error',
          message: `Permission ${permission.resource} grants execute without explicit tool approval`,
          nodeId: agent.id as never,
          details: { resource: permission.resource },
        });
      }
      if (permission.expiresAt && permission.expiresAt < new Date().toISOString()) {
        issues.push({
          code: 'MISSING_PERMISSION',
          severity: 'warning',
          message: `Permission ${permission.resource} expired at ${permission.expiresAt}`,
          nodeId: agent.id as never,
        });
      }
    }

    // Budget vs policy.
    const policy = await this.policies.current(organizationId);
    if (config.costBudget.maxCostUsd > policy.budget.perRunUsd) {
      issues.push({
        code: 'RESOURCE_BUDGET_VIOLATION',
        severity: 'error',
        message: `Agent cost budget $${config.costBudget.maxCostUsd} exceeds the policy per-run budget $${policy.budget.perRunUsd}`,
        nodeId: agent.id as never,
      });
    }

    // Retry hygiene.
    if (config.retryPolicy.maxAttempts > 1 && config.retryPolicy.retryOn.length === 0) {
      issues.push({
        code: 'MISSING_ERROR_HANDLER',
        severity: 'warning',
        message: 'Retries are enabled but no retryable error classes are configured',
        nodeId: agent.id as never,
      });
    }

    // Context sources must exist.
    for (const sourceId of config.contextPolicy.sources) {
      const exists = await this.storeHas('context_sources', sourceId, organizationId);
      if (!exists) {
        issues.push({
          code: 'BROKEN_REFERENCE',
          severity: 'error',
          message: `Context source ${sourceId} does not exist`,
          nodeId: agent.id as never,
        });
      }
    }

    const errors = issues.filter((i) => i.severity === 'error').length;
    const warnings = issues.filter((i) => i.severity === 'warning').length;
    return {
      workflowVersionId: version.id,
      valid: errors === 0,
      errors,
      warnings,
      issues,
      checkedAt: new Date().toISOString(),
    };
  }

  private async storeHas(table: string, id: string, organizationId: string): Promise<boolean> {
    return (await this.store.get(table, id, organizationId)) !== null;
  }

  async publish(
    tenant: { organizationId: string; userId: string },
    agentId: string,
    correlationId?: string,
  ): Promise<AgentVersionRecord> {
    const { agent, version } = await this.get(tenant.organizationId, agentId);
    if (!version) {
      throw WeftException.notFound(`Agent ${agentId} has no current version`, 'WEFT-AGENT-002');
    }
    const report = await this.validate(tenant.organizationId, agentId);
    if (!report.valid) {
      throw WeftException.invalid(
        `Agent version cannot be published: ${report.errors} validation error(s)`,
        'WEFT-AGENT-001',
        { issues: report.issues },
      );
    }
    // Earlier published versions become deprecated.
    const existing = await this.repository.listVersions(agentId, tenant.organizationId, { limit: 200 });
    for (const prior of existing.items) {
      if (prior.status === 'published') {
        await this.repository.patchVersion(prior.id, tenant.organizationId, { status: 'deprecated' });
      }
    }
    await this.repository.patchVersion(version.id, tenant.organizationId, { status: 'published' });
    await this.repository.patchAgent(agentId, tenant.organizationId, {
      currentVersionId: version.id,
      lifecycleState: 'published',
      updatedAt: new Date().toISOString(),
    });
    await this.audit.append(tenant.organizationId, {
      actorId: tenant.userId,
      actorType: 'user',
      action: 'agent.published',
      targetType: 'agent_version',
      targetId: version.id,
      outcome: 'success',
      metadata: { agentId, configHash: version.configHash },
    }, correlationId);
    return (await this.repository.findVersion(version.id, tenant.organizationId))!;
  }

  async listVersions(organizationId: string, agentId: string, page: PageRequest): Promise<PageResult<AgentVersionRecord>> {
    await this.get(organizationId, agentId);
    return this.repository.listVersions(agentId, organizationId, page);
  }

  async metrics(organizationId: string, agentId: string): Promise<ReliabilityMetrics> {
    await this.get(organizationId, agentId);
    const runs = await this.repository.listAgentRuns(organizationId, agentId);
    const total = runs.length;
    const completed = runs.filter((r) => r.state === 'completed').length;
    const failed = runs.filter((r) => r.state === 'failed' || r.state === 'cancelled' || r.state === 'expired').length;
    const latencies = runs
      .filter((r) => r.startedAt && r.endedAt)
      .map((r) => new Date(r.endedAt!).getTime() - new Date(r.startedAt!).getTime());
    const tokenUsage = runs.reduce(
      (acc, run) => ({ prompt: acc.prompt, completion: acc.completion, total: acc.total + run.tokens }),
      { prompt: 0, completion: 0, total: 0 },
    );
    return {
      runs: total,
      successRate: total > 0 ? round3(completed / total) : 0,
      averageLatencyMs: latencies.length > 0 ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length) : 0,
      averageCostUsd: total > 0 ? round3(runs.reduce((sum, r) => sum + r.costUsd, 0) / total) : 0,
      retryRate: total > 0 ? round3(runs.filter((r) => r.state === 'retrying').length / total) : 0,
      tokenUsage,
      lastEvaluatedAt: new Date().toISOString(),
    };
  }

  /** Feeds the workflow validator's agent registry. */
  async listAgentVersionEntries(organizationId: string): Promise<Array<{ agentId: string; versionId: string; exists: boolean }>> {
    const versions = await this.repository.listCurrentVersions(organizationId);
    return versions.map((version) => ({ agentId: version.agentId, versionId: version.id, exists: true }));
  }

  private async requireWorkspaceOf(organizationId: string): Promise<string> {
    const workspaces = await this.workspaces.list(organizationId, { limit: 1 });
    if (workspaces.items.length === 0) {
      throw WeftException.notFound('No workspace available; create one first', 'WEFT-DATA-002');
    }
    return workspaces.items[0]!.id;
  }
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}
