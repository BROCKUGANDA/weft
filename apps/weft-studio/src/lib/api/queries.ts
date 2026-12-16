/**
 * TanStack Query hooks, one group per contract group. Every hook calls the API
 * through lib/api/client (or the demo router in demo mode) — pages never fetch
 * directly and never render mock rows.
 */

import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import type {
  Agent,
  AgentRun,
  AgentVersion,
  ApprovalRequest,
  AuditEvent,
  CollaboratorPresence,
  ConnectorInstance,
  ContextDocument,
  ContextSource,
  Membership,
  MissionSpec,
  Organization,
  OrganizationPolicy,
  Paginated,
  RunState,
  ToolRun,
  TraceRecord,
  UsageRecord,
  WorkflowRun,
  WorkflowVersion,
  EvaluationSuite,
  EvaluationRun as EvaluationRunShape,
} from '@weft/shared-types';
import type { EventEnvelope } from '@weft/event-protocol';
import { apiData, apiPage, apiRaw } from './client';
import { routes } from './routes';
import type {
  Checkpoint,
  CollaborationSession,
  ConnectorCatalogEntry,
  ConnectorTestResult,
  ConnectorUsage,
  EvaluationComparison,
  Health,
  MissionTemplate as MissionTemplateShape,
  Payload,
  ReplayTimeline,
  SyncConflict,
  UsageSummary,
  UserProfile,
  WorkflowDefinitionSummary,
  BillingCheckout,
  BillingView,
} from './domain';

// Re-exports keep page imports on one module.
export type {
  Agent,
  AgentRun,
  AgentVersion,
  ApprovalRequest,
  AuditEvent,
  ConnectorInstance,
  ContextSource,
  ContextDocument,
  EventEnvelope,
  Membership,
  MissionSpec,
  Organization,
  OrganizationPolicy,
  Paginated,
  RunState,
  ToolRun,
  TraceRecord,
  UsageRecord,
  WorkflowRun,
  WorkflowVersion,
  EvaluationSuite,
  EvaluationRunShape,
  Checkpoint,
  CollaborationSession,
  ConnectorCatalogEntry,
  EvaluationComparison,
  Health,
  Payload,
  ReplayTimeline,
  SyncConflict,
  UsageSummary,
  UserProfile,
  WorkflowDefinitionSummary,
  CollaboratorPresence as CollaborationSessionPresence,
};

type PageOf<T> = Paginated<T>;

// ---------------------------------------------------------------- auth

export function useMe(): UseQueryResult<UserProfile> {
  return useQuery({ queryKey: ['auth', 'me'], queryFn: () => apiData<UserProfile>(routes.auth.me()) });
}

export function useHealth(): UseQueryResult<Health> {
  return useQuery({
    queryKey: ['platform', 'health'],
    queryFn: () => apiData<Health>(routes.platform.health()),
    refetchInterval: 30_000,
  });
}

// ---------------------------------------------------------------- organizations

export function useOrganizations(): UseQueryResult<PageOf<Organization>> {
  return useQuery({
    queryKey: ['organizations'],
    queryFn: () => apiPage<Organization>(routes.organizations.list()),
  });
}

export function useMembers(orgId: string | undefined): UseQueryResult<PageOf<Membership>> {
  return useQuery({
    queryKey: ['organizations', orgId, 'members'],
    queryFn: () => apiPage<Membership>(routes.organizations.members(orgId!)),
    enabled: Boolean(orgId),
  });
}

// ---------------------------------------------------------------- workspaces

export function useWorkspaces(): UseQueryResult<PageOf<{ id: string; name: string; description: string; createdAt: string; createdBy: string }>> {
  return useQuery({
    queryKey: ['workspaces'],
    queryFn: () => apiPage<{ id: string; name: string; description: string; createdAt: string; createdBy: string }>(routes.workspaces.list()),
  });
}

export function useWorkspace(workspaceId: string | undefined): UseQueryResult<{ id: string; name: string; description: string; createdAt: string; createdBy: string }> {
  return useQuery({
    queryKey: ['workspaces', workspaceId],
    queryFn: () => apiData<{ id: string; name: string; description: string; createdAt: string; createdBy: string }>(routes.workspaces.get(workspaceId!)),
    enabled: Boolean(workspaceId),
  });
}

// ---------------------------------------------------------------- missions

export function useMissions(): UseQueryResult<PageOf<MissionSpec>> {
  return useQuery({
    queryKey: ['missions'],
    queryFn: () => apiPage<MissionSpec>(routes.missions.list()),
  });
}

export function useMission(missionId: string | undefined): UseQueryResult<MissionSpec> {
  return useQuery({
    queryKey: ['missions', missionId],
    queryFn: () => apiData<MissionSpec>(routes.missions.get(missionId!)),
    enabled: Boolean(missionId),
  });
}

export function useMissionPlanProgress(missionId: string | undefined, active: boolean): UseQueryResult<{
        missionVersionId: string;
        stage: string;
        stageIndex: number;
        stageCount: number;
        message?: string;
        updatedAt: string;
      }> {
  return useQuery({
    queryKey: ['missions', missionId, 'plan'],
    queryFn: () =>
      apiData<{
        missionVersionId: string;
        stage: string;
        stageIndex: number;
        stageCount: number;
        message?: string;
        updatedAt: string;
      }>(routes.missions.planProgress(missionId!)),
    enabled: Boolean(missionId) && active,
    // Poll only while planning is in flight; stage order — never percentages.
    refetchInterval: (query: { state: { data?: { stageIndex?: number } | undefined } }) => {
      const stageIndex = query.state.data?.stageIndex ?? 0;
      return stageIndex >= 6 ? false : 2_000;
    },
  });
}

export function useMissionTemplates(): UseQueryResult<PageOf<MissionTemplateShape>> {
  return useQuery({
    queryKey: ['missions', 'templates'],
    queryFn: () => apiPage<MissionTemplateShape>(routes.missions.templates()),
  });
}

// ---------------------------------------------------------------- agents

export function useAgents(): UseQueryResult<PageOf<Agent>> {
  return useQuery({ queryKey: ['agents'], queryFn: () => apiPage<Agent>(routes.agents.list()) });
}

export function useAgent(agentId: string | undefined): UseQueryResult<Agent> {
  return useQuery({
    queryKey: ['agents', agentId],
    queryFn: () => apiData<Agent>(routes.agents.get(agentId!)),
    enabled: Boolean(agentId),
  });
}

export function useAgentVersions(agentId: string | undefined): UseQueryResult<PageOf<AgentVersion>> {
  return useQuery({
    queryKey: ['agents', agentId, 'versions'],
    queryFn: () => apiPage<AgentVersion>(routes.agents.versions(agentId!)),
    enabled: Boolean(agentId),
  });
}

export function useAgentMetrics(agentId: string | undefined): UseQueryResult<{
        runs: number;
        successRate: number;
        averageLatencyMs: number;
        averageCostUsd: number;
        retryRate: number;
        tokenUsage: { prompt: number; completion: number; total: number };
        lastEvaluatedAt?: string;
      }> {
  return useQuery({
    queryKey: ['agents', agentId, 'metrics'],
    queryFn: () =>
      apiData<{
        runs: number;
        successRate: number;
        averageLatencyMs: number;
        averageCostUsd: number;
        retryRate: number;
        tokenUsage: { prompt: number; completion: number; total: number };
        lastEvaluatedAt?: string;
      }>(routes.agents.metrics(agentId!)),
    enabled: Boolean(agentId),
  });
}

export function useAgentTemplates(): UseQueryResult<PageOf<{
        id: string;
        name: string;
        role: string;
        description: string;
        published: boolean;
        author: string;
        version: number;
      }>> {
  return useQuery({
    queryKey: ['agents', 'templates'],
    queryFn: () =>
      apiPage<{
        id: string;
        name: string;
        role: string;
        description: string;
        published: boolean;
        author: string;
        version: number;
      }>(routes.agents.templates()),
  });
}

// ---------------------------------------------------------------- workflows

export function useWorkflows(): UseQueryResult<PageOf<WorkflowDefinitionSummary>> {
  return useQuery({
    queryKey: ['workflows'],
    queryFn: () => apiPage<WorkflowDefinitionSummary>(routes.workflows.list()),
  });
}

export function useWorkflow(workflowId: string | undefined): UseQueryResult<WorkflowDefinitionSummary> {
  return useQuery({
    queryKey: ['workflows', workflowId],
    queryFn: () => apiData<WorkflowDefinitionSummary>(routes.workflows.get(workflowId!)),
    enabled: Boolean(workflowId),
  });
}

export function useWorkflowVersions(workflowId: string | undefined): UseQueryResult<PageOf<WorkflowVersion>> {
  return useQuery({
    queryKey: ['workflows', workflowId, 'versions'],
    queryFn: () => apiPage<WorkflowVersion>(routes.workflows.versions(workflowId!)),
    enabled: Boolean(workflowId),
  });
}

/** Loads one workflow version with its graph. */
export function useWorkflowVersion(workflowVersionId: string | undefined): UseQueryResult<WorkflowVersion> {
  return useQuery({
    queryKey: ['workflow-versions', workflowVersionId],
    queryFn: () => apiData<WorkflowVersion>(routes.workflows.getVersion(workflowVersionId!)),
    enabled: Boolean(workflowVersionId),
  });
}

// ---------------------------------------------------------------- connectors

export function useConnectors(): UseQueryResult<PageOf<ConnectorInstance>> {
  return useQuery({
    queryKey: ['connectors'],
    queryFn: () => apiPage<ConnectorInstance>(routes.connectors.list()),
  });
}

export function useConnectorCatalog(): UseQueryResult<PageOf<ConnectorCatalogEntry>> {
  return useQuery({
    queryKey: ['connectors', 'catalog'],
    queryFn: () => apiPage<ConnectorCatalogEntry>(routes.connectors.catalog()),
  });
}

// ---------------------------------------------------------------- context

export function useContextSources(): UseQueryResult<PageOf<ContextSource>> {
  return useQuery({
    queryKey: ['context', 'sources'],
    queryFn: () => apiPage<ContextSource>(routes.context.sources()),
  });
}

export function useContextDocuments(sourceId: string | undefined): UseQueryResult<PageOf<ContextDocument>> {
  return useQuery({
    queryKey: ['context', 'sources', sourceId, 'documents'],
    queryFn: () => apiPage<ContextDocument>(routes.context.documents(sourceId!)),
    enabled: Boolean(sourceId),
  });
}

// ---------------------------------------------------------------- runs

export function useRuns(): UseQueryResult<PageOf<WorkflowRun>> {
  return useQuery({ queryKey: ['runs'], queryFn: () => apiPage<WorkflowRun>(routes.runs.list()) });
}

export function useRun(runId: string | undefined): UseQueryResult<WorkflowRun> {
  return useQuery({
    queryKey: ['runs', runId],
    queryFn: () => apiData<WorkflowRun>(routes.runs.get(runId!)),
    enabled: Boolean(runId),
    refetchInterval: (query: { state: { data?: { state?: string } | undefined } }) => {
      const state = query.state.data?.state;
      const terminal = state && ['completed', 'failed', 'cancelled', 'expired'].includes(state);
      return terminal ? false : 5_000;
    },
  });
}

export function useRunEvents(runId: string | undefined, active: boolean): UseQueryResult<PageOf<EventEnvelope>> {
  return useQuery({
    queryKey: ['runs', runId, 'events'],
    queryFn: () => apiPage<EventEnvelope>(routes.runs.events(runId!)),
    enabled: Boolean(runId),
    refetchInterval: active ? 4_000 : false,
  });
}

export function useRunAgentRuns(runId: string | undefined): UseQueryResult<PageOf<AgentRun>> {
  return useQuery({
    queryKey: ['runs', runId, 'agents'],
    queryFn: () => apiPage<AgentRun>(routes.runs.agents(runId!)),
    enabled: Boolean(runId),
  });
}

export function useRunToolRuns(runId: string | undefined): UseQueryResult<PageOf<ToolRun>> {
  return useQuery({
    queryKey: ['runs', runId, 'tools'],
    queryFn: () => apiPage<ToolRun>(routes.runs.tools(runId!)),
    enabled: Boolean(runId),
  });
}

export function useRunPayload(runId: string | undefined, payloadId: string | undefined) {
  return useQuery({
    queryKey: ['runs', runId, 'payloads', payloadId],
    queryFn: () => apiRaw<Payload>(routes.runs.payload(runId!, payloadId!)),
    enabled: Boolean(runId) && Boolean(payloadId),
  });
}

// ---------------------------------------------------------------- traces

export function useTraces(): UseQueryResult<PageOf<TraceRecord>> {
  return useQuery({ queryKey: ['traces'], queryFn: () => apiPage<TraceRecord>(routes.traces.list()) });
}

export function useTrace(traceId: string | undefined): UseQueryResult<TraceRecord> {
  return useQuery({
    queryKey: ['traces', traceId],
    queryFn: () => apiData<TraceRecord>(routes.traces.get(traceId!)),
    enabled: Boolean(traceId),
  });
}

// ---------------------------------------------------------------- replays

export function useReplayTimeline(runId: string | undefined): UseQueryResult<ReplayTimeline> {
  return useQuery({
    queryKey: ['replays', runId],
    queryFn: () => apiData<ReplayTimeline>(routes.replays.timeline(runId!)),
    enabled: Boolean(runId),
  });
}

export function useCheckpoints(runId: string | undefined): UseQueryResult<Checkpoint[]> {
  return useQuery({
    queryKey: ['replays', runId, 'checkpoints'],
    queryFn: () => apiData<Checkpoint[]>(routes.replays.checkpoints(runId!)),
    enabled: Boolean(runId),
  });
}

// ---------------------------------------------------------------- evaluations

export function useEvaluationSuites(): UseQueryResult<PageOf<EvaluationSuite>> {
  return useQuery({
    queryKey: ['evaluations', 'suites'],
    queryFn: () => apiPage<EvaluationSuite>(routes.evaluations.suites()),
  });
}

export function useEvaluationRun(evaluationRunId: string | undefined): UseQueryResult<EvaluationRunShape> {
  return useQuery({
    queryKey: ['evaluations', 'runs', evaluationRunId],
    queryFn: () => apiData<EvaluationRunShape>(routes.evaluations.run(evaluationRunId!)),
    enabled: Boolean(evaluationRunId),
  });
}

export function useEvaluationComparison(evaluationRunId: string | undefined): UseQueryResult<EvaluationComparison> {
  return useQuery({
    queryKey: ['evaluations', 'runs', evaluationRunId, 'compare'],
    queryFn: () => apiData<EvaluationComparison>(routes.evaluations.compare(evaluationRunId!)),
    enabled: Boolean(evaluationRunId),
  });
}

// ---------------------------------------------------------------- governance

export function useCurrentPolicy(): UseQueryResult<OrganizationPolicy> {
  return useQuery({
    queryKey: ['policies', 'current'],
    queryFn: () => apiData<OrganizationPolicy>(routes.policies.current()),
  });
}

export function usePolicies(): UseQueryResult<PageOf<OrganizationPolicy>> {
  return useQuery({
    queryKey: ['policies'],
    queryFn: () => apiPage<OrganizationPolicy>(routes.policies.list()),
  });
}

export function useAudit(): UseQueryResult<PageOf<AuditEvent>> {
  return useQuery({ queryKey: ['audit'], queryFn: () => apiPage<AuditEvent>(routes.audit.list()) });
}

export function useApprovals(): UseQueryResult<PageOf<ApprovalRequest>> {
  return useQuery({
    queryKey: ['approvals'],
    queryFn: () => apiPage<ApprovalRequest>(routes.approvals.list()),
    refetchInterval: 15_000,
  });
}

export function useApproval(approvalId: string | undefined): UseQueryResult<ApprovalRequest> {
  return useQuery({
    queryKey: ['approvals', approvalId],
    queryFn: () => apiData<ApprovalRequest>(routes.approvals.get(approvalId!)),
    enabled: Boolean(approvalId),
  });
}

// ---------------------------------------------------------------- usage

export function useUsageSummary(): UseQueryResult<UsageSummary> {
  return useQuery({
    queryKey: ['usage', 'summary'],
    queryFn: () => apiData<UsageSummary>(routes.usage.summary()),
  });
}

export function useUsageRecords(): UseQueryResult<PageOf<UsageRecord>> {
  return useQuery({
    queryKey: ['usage', 'records'],
    queryFn: () => apiPage<UsageRecord>(routes.usage.records()),
  });
}

export function usePricing(): UseQueryResult<{
        version: string;
        effectiveFrom: string;
        entries: Array<{
          provider: string;
          model: string;
          promptUsdPer1M: number;
          completionUsdPer1M: number;
          effectiveFrom: string;
          source: string;
        }>;
      }> {
  return useQuery({
    queryKey: ['usage', 'pricing'],
    queryFn: () =>
      apiData<{
        version: string;
        effectiveFrom: string;
        entries: Array<{
          provider: string;
          model: string;
          promptUsdPer1M: number;
          completionUsdPer1M: number;
          effectiveFrom: string;
          source: string;
        }>;
      }>(routes.usage.pricing()),
  });
}

// ---------------------------------------------------------------- collaboration

export function useCollaborationSession(sessionId: string | undefined): UseQueryResult<CollaborationSession> {
  return useQuery({
    queryKey: ['collaboration', sessionId],
    queryFn: () => apiData<CollaborationSession>(routes.collaboration.session(sessionId!)),
    enabled: Boolean(sessionId),
  });
}

export function useSyncConflicts(sessionId: string | undefined): UseQueryResult<SyncConflict[]> {
  return useQuery({
    queryKey: ['collaboration', sessionId, 'conflicts'],
    queryFn: () => apiData<SyncConflict[]>(routes.collaboration.conflicts(sessionId!)),
    enabled: Boolean(sessionId),
    refetchInterval: 10_000,
  });
}

// ---------------------------------------------------------------- mutations

function useInvalidator() {
  const queryClient = useQueryClient();
  return (keys: string[][]) => {
    for (const key of keys) queryClient.invalidateQueries({ queryKey: key });
  };
}

export function useCreateSession() {
  return useMutation({
    mutationFn: (body: { email: string; oidcCode?: string }) => apiData(routes.auth.createSession(), body),
  });
}

export function useRevokeSession() {
  return useMutation({ mutationFn: () => apiData(routes.auth.revoke()) });
}

export function useCreateMission() {
  const invalidate = useInvalidator();
  return useMutation({
    mutationFn: (body: unknown) => apiData<MissionSpec>(routes.missions.create(), body),
    onSuccess: () => invalidate([['missions']]),
  });
}

export function useSaveAgentDraft(agentId: string) {
  const invalidate = useInvalidator();
  return useMutation({
    mutationFn: (body: unknown) => apiData<AgentVersion>(routes.agents.saveDraft(agentId), body),
    onSuccess: () => invalidate([['agents'], ['agents', agentId, 'versions']]),
  });
}

export function useValidateAgent(agentId: string) {
  return useMutation({
    mutationFn: (body: unknown) =>
      apiData<{ valid: boolean; errors: number; warnings: number; issues: Array<{ code: string; severity: string; message: string }> }>(
        routes.agents.validate(agentId),
        body,
      ),
  });
}

export function usePublishAgent(agentId: string) {
  const invalidate = useInvalidator();
  return useMutation({
    mutationFn: () => apiData<AgentVersion>(routes.agents.publish(agentId)),
    onSuccess: () => invalidate([['agents']]),
  });
}

export function useSaveWorkflowVersion(workflowId: string) {
  const invalidate = useInvalidator();
  return useMutation({
    mutationFn: (body: unknown) => apiData<WorkflowVersion>(routes.workflows.saveVersion(workflowId), body),
    onSuccess: () => invalidate([['workflows'], ['workflows', workflowId, 'versions']]),
  });
}

export function useValidateWorkflowVersion(workflowVersionId: string) {
  return useMutation({
    mutationFn: (body: unknown) =>
      apiData<{ valid: boolean; errors: number; warnings: number; issues: Array<{ code: string; severity: string; message: string; nodeId?: string; edgeId?: string }> }>(
        routes.workflows.validateVersion(workflowVersionId),
        body,
      ),
  });
}

export function useStartRun() {
  const invalidate = useInvalidator();
  return useMutation({
    mutationFn: (body: unknown) => apiData<WorkflowRun>(routes.runs.start(), body),
    onSuccess: () => invalidate([['runs']]),
  });
}

export function useControlRun(runId: string) {
  const invalidate = useInvalidator();
  return useMutation({
    mutationFn: (body: { action: 'pause' | 'resume' | 'cancel' | 'retry_from_checkpoint'; reason?: string; checkpointId?: string }) =>
      apiData<WorkflowRun>(routes.runs.control(runId), body),
    onSuccess: () => invalidate([['runs'], ['runs', runId]]),
  });
}

export function useDecideApproval() {
  const invalidate = useInvalidator();
  return useMutation({
    mutationFn: ({ approvalId, body }: { approvalId: string; body: unknown }) =>
      apiData<ApprovalRequest>(routes.approvals.decide(approvalId), body),
    onSuccess: () => invalidate([['approvals']]),
  });
}

export function useEmergencyStop() {
  const invalidate = useInvalidator();
  return useMutation({
    mutationFn: (body: { reason: string }) => apiData<OrganizationPolicy>(routes.policies.emergencyStop(), body),
    onSuccess: () => invalidate([['policies'], ['audit']]),
  });
}

export function useEmergencyStopRelease() {
  const invalidate = useInvalidator();
  return useMutation({
    mutationFn: () => apiData<OrganizationPolicy>(routes.policies.emergencyStopRelease()),
    onSuccess: () => invalidate([['policies'], ['audit']]),
  });
}

export function useActivatePolicy() {
  const invalidate = useInvalidator();
  return useMutation({
    mutationFn: (policyId: string) => apiData<OrganizationPolicy>(routes.policies.activate(policyId)),
    onSuccess: () => invalidate([['policies']]),
  });
}

export function useUpdateOrganization(orgId: string) {
  const invalidate = useInvalidator();
  return useMutation({
    mutationFn: (body: unknown) => apiData<Organization>(routes.organizations.update(orgId), body),
    onSuccess: () => invalidate([['organizations'], ['auth']]),
  });
}

export function useChangeMemberRole(orgId: string) {
  const invalidate = useInvalidator();
  return useMutation({
    mutationFn: ({ membershipId, role }: { membershipId: string; role: string }) =>
      apiData<Membership>(routes.organizations.changeMemberRole(orgId, membershipId), { role }),
    onSuccess: () => invalidate([['organizations', orgId, 'members']]),
  });
}

export function useCreateWorkspace() {
  const invalidate = useInvalidator();
  return useMutation({
    mutationFn: (body: { name: string; description: string }) => apiData(routes.workspaces.create(), body),
    onSuccess: () => invalidate([['workspaces']]),
  });
}

export function useCreateContextSource() {
  const invalidate = useInvalidator();
  return useMutation({
    mutationFn: (body: unknown) => apiData<ContextSource>(routes.context.createSource(), body),
    onSuccess: () => invalidate([['context']]),
  });
}

export function useTestConnector() {
  return useMutation({
    mutationFn: (connectorId: string) => apiData<ConnectorTestResult>(routes.connectors.test(connectorId)),
  });
}

export function useRotateConnector() {
  const invalidate = useInvalidator();
  return useMutation({
    mutationFn: (connectorId: string) => apiData<ConnectorInstance>(routes.connectors.rotate(connectorId)),
    onSuccess: () => invalidate([['connectors']]),
  });
}

export function useRevokeConnector() {
  const invalidate = useInvalidator();
  return useMutation({
    mutationFn: (connectorId: string) => apiData<ConnectorInstance>(routes.connectors.revoke(connectorId)),
    onSuccess: () => invalidate([['connectors']]),
  });
}

export function useCreateEvaluationSuite() {
  const invalidate = useInvalidator();
  return useMutation({
    mutationFn: (body: unknown) => apiData<EvaluationSuite>(routes.evaluations.createSuite(), body),
    onSuccess: () => invalidate([['evaluations']]),
  });
}

export function useStartEvaluationRun() {
  const invalidate = useInvalidator();
  return useMutation({
    mutationFn: (body: unknown) => apiData<EvaluationRunShape>(routes.evaluations.startRun(), body),
    onSuccess: () => invalidate([['evaluations']]),
  });
}

export function useBranchRun(runId: string) {
  const invalidate = useInvalidator();
  return useMutation({
    mutationFn: (body: { checkpointId?: string }) => apiData<WorkflowRun>(routes.replays.branch(runId), body),
    onSuccess: () => invalidate([['runs']]),
  });
}

export function useOpenCollaborationSession() {
  const invalidate = useInvalidator();
  return useMutation({
    mutationFn: (body: { subject: string; workspaceId: string }) =>
      apiData<CollaborationSession>(routes.collaboration.openSession(), body),
    onSuccess: () => invalidate([['collaboration']]),
  });
}

export function useResolveConflict(sessionId: string) {
  const invalidate = useInvalidator();
  return useMutation({
    mutationFn: (body: { conflictId: string; resolution: 'server' | 'client' }) =>
      apiData<SyncConflict>(routes.collaboration.resolve(sessionId), body),
    onSuccess: () => invalidate([['collaboration', sessionId, 'conflicts']]),
  });
}

export function useBilling(): UseQueryResult<BillingView> {
  return useQuery({
    queryKey: ['billing'],
    queryFn: () => apiData<BillingView>(routes.billing.get()),
  });
}

export function useBillingCheckout() {
  return useMutation({
    mutationFn: () => apiData<BillingCheckout>(routes.billing.checkout(), { plan: 'pro' }),
  });
}

export function useBillingVerify() {
  const invalidate = useInvalidator();
  return useMutation({
    mutationFn: (reference: string) => apiData<BillingView>(routes.billing.verify(), { reference }),
    onSuccess: () => invalidate([['billing']]),
  });
}

export type { PageOf };
