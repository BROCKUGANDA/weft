import { Module } from '@nestjs/common';
import {
  InMemoryWorkflowRunner,
  TemporalWorkflowRunner,
  defaultPolicySnapshot,
  type ApprovalRequestSpec,
  type RunContext,
  type StepRequest,
  type WorkflowRunner,
} from '@weft/workflow-engine';
import {
  createGateway,
  InMemoryEventStore,
  PostgresEventStore,
  type CreatedGateway,
} from '@weft/realtime-gateway';
import { Pool } from 'pg';
import { resolveDriverName } from '../../repositories/store';
import { RunsController } from './runs.controller';
import { RunsRepository } from './runs.repository';
import { RunsService } from './runs.service';
import { RunEventStore } from './run-event-store';
import { AgentRuntimeHttpClient } from './agent-runtime.client';
import {
  createActivityAdapters,
  loadEngineWorkflowVersion,
  resolvePolicySnapshot,
  TenantStoreCheckpointStore,
  type GatewayEventStoreLike,
} from './runner-adapters';
import { TokenService } from '../../common/token.service';
import { logger } from '../../common/logger';
import { STORE, type TenantStore } from '../../repositories/store.symbol';
import { AgentsRepository } from '../agents/agents.repository';
import { AgentsModule } from '../agents/agents.module';
import { AuditModule } from '../audit/audit.module';
import { AuditService } from '../audit/audit.service';
import { WorkflowsModule } from '../workflows/workflows.module';
import { PoliciesModule } from '../policies/policies.module';
import { AuthorizationService } from '../policies/authorization.service';
import { ApprovalsModule } from '../approvals/approvals.module';
import { ApprovalsService } from '../approvals/approvals.service';
import { ConnectorsModule } from '../connectors/connectors.module';
import { ToolRegistryService } from '../connectors/tool-registry.service';
import { WEFT_SECRET_STORE, type SecretStore } from '../connectors/secret-store';

/** DI token for the workflow runner (in-memory or Temporal, by env). */
export { WORKFLOW_RUNNER, REALTIME_GATEWAY } from './runner.token';
import { WORKFLOW_RUNNER, REALTIME_GATEWAY } from './runner.token';

function createRealtimeGateway(tokenService: TokenService, store: TenantStore): CreatedGateway {
  const eventStore =
    resolveDriverName() === 'postgres'
      ? new PostgresEventStore(new Pool({ connectionString: process.env.DATABASE_URL }) as never)
      : new InMemoryEventStore();
  return createGateway({
    eventStore,
    authenticate: async (input) => {
      const token = input.token;
      if (!token) return null;
      const claims = await tokenService.verifyAccessToken(token);
      if (!claims || claims.expired) return null;
      const memberships = await store.list<{ organizationId: string }>('memberships', {
        organizationId: '*',
        filters: { userId: claims.userId },
        limit: 200,
      });
      const workspaceIds: string[] = [];
      for (const membership of memberships) {
        const workspaces = await store.list<{ id: string }>('workspaces', {
          organizationId: membership.organizationId,
          limit: 500,
        });
        workspaceIds.push(...workspaces.map((w) => w.id));
      }
      return {
        userId: claims.userId,
        organizationId: memberships[0]?.organizationId ?? '',
        workspaceIds,
      };
    },
  });
}

function createWorkflowRunner(
  gateway: CreatedGateway,
  agentRuntime: AgentRuntimeHttpClient,
  store: TenantStore,
  agents: AgentsRepository,
  runs: RunsRepository,
  events: RunEventStore,
  approvals: ApprovalsService,
  audit: AuditService,
  authorization: AuthorizationService,
  toolRegistryService: ToolRegistryService,
  secretStore: SecretStore,
): WorkflowRunner {
  const checkpoints = new TenantStoreCheckpointStore(store, runs);
  const loadWorkflowVersion = (workflowVersionId: string) =>
    loadEngineWorkflowVersion(store, workflowVersionId);
  const adapters = createActivityAdapters({
    store,
    agentRuntime,
    agents,
    runs,
    events,
    approvals,
    audit,
    authorization,
    toolRegistryService,
    secretStore,
    gateway,
    gatewayEventStore: gateway.options.eventStore as GatewayEventStoreLike,
  });

  let runner: WorkflowRunner & { decideApproval?: InMemoryWorkflowRunner['decideApproval'] };
  const onApprovalRequested = async (ctx: RunContext, request: ApprovalRequestSpec): Promise<void> => {
      // Persist the approval row, then bridge its decision into the runner.
      const policy = await authorization.activePolicy(ctx.organizationId);
      const row = await approvals.create(
        {
          organizationId: ctx.organizationId,
          runId: ctx.runId,
          nodeId: request.nodeId,
          operation: {
            toolId: request.allowedOperations[0] ?? request.nodeId,
            summary: request.summary,
            arguments: {
              executorApprovalId: request.approvalId,
              allowedOperations: request.allowedOperations,
            },
            fingerprint: request.fingerprint,
          },
          requestedBy: ctx.createdBy,
          requiredApprovals: request.requiredApprovals,
          requiredRoles: [request.requiredRole],
          policyVersion: policy.version,
          ...(request.expiryMs > 0 ? { expiryMinutes: Math.ceil(request.expiryMs / 60_000) } : {}),
        },
        ctx.correlationId,
      );
      const deadline = Date.now() + Math.max(request.expiryMs * 2, 10 * 60_000);
      const timer = setInterval(() => {
        void (async () => {
          try {
            const current = await approvals.get(ctx.organizationId, row.id);
            if (current.state === 'approved' || current.state === 'rejected') {
              clearInterval(timer);
              runner.decideApproval?.(
                ctx.runId,
                request.nodeId,
                current.state,
                {
                  id: current.approvals[0]?.approverId ?? current.decidedBy ?? ctx.createdBy,
                  role: current.approvals[0]?.approverRole ?? request.requiredRole,
                  fingerprint:
                    current.approvals[0]?.operationFingerprint ?? request.fingerprint,
                },
              );
            } else if (current.state === 'expired' || current.state === 'cancelled') {
              clearInterval(timer);
              runner.decideApproval?.(ctx.runId, request.nodeId, 'rejected', {
                id: current.decidedBy ?? ctx.createdBy,
                role: request.requiredRole,
                fingerprint: request.fingerprint,
              });
            } else if (Date.now() > deadline) {
              clearInterval(timer);
            }
          } catch {
            // Row not readable this tick; keep polling until the deadline.
          }
        })();
      }, 25);
      if (typeof timer === 'object' && 'unref' in timer) timer.unref();
    };

  if (process.env.TEMPORAL_ADDRESS) {
    runner = new TemporalWorkflowRunner({
      taskQueue: 'weft-runs',
      address: process.env.TEMPORAL_ADDRESS,
      loadWorkflowVersion,
      checkpoints,
    });
    logger.warn(
      'TEMPORAL_ADDRESS set: using TemporalWorkflowRunner client; no Temporal worker is hosted by core-api in this topology, so workflows will not progress until a worker polls task queue weft-runs',
    );
  } else {
    runner = new InMemoryWorkflowRunner({
      loadWorkflowVersion,
      activities: adapters,
      checkpoints,
      // The executor's event log sink is the durable path: forward every
      // envelope into the core event store + realtime gateway via the adapter.
      eventSink: {
        append: async (envelope) =>
          adapters.recordEvent(
            {
              runId: envelope.runId ?? '',
              organizationId: envelope.organizationId,
            } as never,
            envelope,
          ),
      },
      policy: (request: StepRequest) =>
        request.organizationId
          ? resolvePolicySnapshot(authorization, request.organizationId)
          : defaultPolicySnapshot(),
      onApprovalRequested,
    });
  }
  return runner;
}

/**
 * Run lifecycle endpoints plus the shared `RunEventStore` (exported for
 * traces/replays/collaboration modules), the workflow runner, and the
 * in-process realtime gateway.
 */
@Module({
  imports: [
    AuditModule,
    WorkflowsModule,
    PoliciesModule,
    ApprovalsModule,
    AgentsModule,
    ConnectorsModule,
  ],
  controllers: [RunsController],
  providers: [
    RunsRepository,
    RunsService,
    RunEventStore,
    TokenService,
    {
      provide: REALTIME_GATEWAY,
      inject: [TokenService, STORE],
      useFactory: (tokenService: TokenService, store: TenantStore) =>
        createRealtimeGateway(tokenService, store),
    },
    {
      provide: AgentRuntimeHttpClient,
      useFactory: () => new AgentRuntimeHttpClient(),
    },
    {
      provide: WORKFLOW_RUNNER,
      inject: [
        REALTIME_GATEWAY,
        AgentRuntimeHttpClient,
        STORE,
        AgentsRepository,
        RunsRepository,
        RunEventStore,
        ApprovalsService,
        AuditService,
        AuthorizationService,
        ToolRegistryService,
        WEFT_SECRET_STORE,
      ],
      useFactory: (
        gateway: CreatedGateway,
        agentRuntime: AgentRuntimeHttpClient,
        store: TenantStore,
        agents: AgentsRepository,
        runs: RunsRepository,
        events: RunEventStore,
        approvals: ApprovalsService,
        audit: AuditService,
        authorization: AuthorizationService,
        toolRegistryService: ToolRegistryService,
        secretStore: SecretStore,
      ): WorkflowRunner =>
        createWorkflowRunner(
          gateway,
          agentRuntime,
          store,
          agents,
          runs,
          events,
          approvals,
          audit,
          authorization,
          toolRegistryService,
          secretStore,
        ),
    },
  ],
  exports: [RunsRepository, RunsService, RunEventStore, WORKFLOW_RUNNER, REALTIME_GATEWAY],
})
export class RunsModule {}
