/**
 * Maps camelCase record fields onto the physical PostgreSQL columns created by
 * `migrations/0001_init.sql`. Listed fields are real scalar columns; every
 * other field of a record is serialized into the table's `data` JSONB column,
 * which keeps nested domain payloads (agent configs, graphs, specs) atomic
 * while hot query paths (id, tenant, state, run_id…) stay indexed SQL.
 */
export const SCALAR_COLUMNS: Record<string, readonly string[]> = {
  users: ['email', 'displayName', 'externalSubject', 'lastLoginAt'],
  organizations: ['name', 'slug', 'settings', 'emergencyStopActive'],
  memberships: ['userId', 'role'],
  roles: ['organizationId', 'name', 'rank'],
  permissions: ['roleId', 'resource', 'actions'],
  workspaces: ['name', 'createdBy', 'revision'],
  missions: ['workspaceId', 'versionId', 'ownerId', 'state', 'version', 'revision', 'createdBy'],
  mission_versions: ['missionId', 'version', 'spec', 'createdBy'],
  mission_plans: ['missionId', 'workspaceId', 'stage', 'stageIndex'],
  mission_templates: ['name', 'category', 'version', 'published', 'createdBy'],
  agents: ['workspaceId', 'name', 'role', 'lifecycleState', 'currentVersionId', 'createdBy', 'clonedFromAgentId', 'clonedFromVersionId'],
  agent_versions: ['agentId', 'version', 'status', 'config', 'configHash', 'createdBy'],
  agent_capabilities: ['agentId', 'capability'],
  tool_definitions: ['workspaceId', 'name', 'provider', 'connectorId'],
  tool_versions: ['toolDefinitionId', 'version', 'inputSchema', 'outputSchema'],
  connector_instances: ['workspaceId', 'provider', 'displayName', 'category', 'state'],
  connector_credentials_metadata: ['connectorInstanceId', 'kind', 'fingerprint', 'expiresAt', 'lastRotatedAt'],
  workflow_definitions: ['workspaceId', 'name', 'currentVersionId', 'createdBy', 'revision'],
  workflow_versions: ['workflowId', 'version', 'status', 'contentHash', 'createdBy', 'publishedAt'],
  workflow_nodes: ['workflowVersionId', 'kind', 'name', 'position'],
  workflow_edges: ['workflowVersionId', 'sourceId', 'targetId', 'type', 'sourcePort', 'targetPort', 'validation'],
  workflow_policies: ['workflowVersionId'],
  organization_policies: ['version', 'status', 'defaultExecutionLevel', 'contentHash'],
  workflow_runs: ['workspaceId', 'missionId', 'workflowVersionId', 'state', 'mode', 'startedAt', 'endedAt', 'durationMs', 'createdBy', 'correlationId', 'errorCode', 'errorMessage', 'errorNodeId'],
  workflow_events: ['runId', 'seq', 'type', 'occurredAt', 'correlationId', 'workspaceId', 'workflowVersionId', 'nodeId', 'edgeId', 'agentRunId', 'toolRunId', 'payloadRef', 'payload'],
  agent_runs: ['runId', 'nodeId', 'agentId', 'agentVersionId', 'state', 'startedAt', 'endedAt', 'costUsd', 'tokens'],
  tool_runs: ['runId', 'nodeId', 'toolId', 'toolVersionId', 'connectorId', 'state', 'startedAt', 'endedAt', 'durationMs', 'outputPayloadRef', 'errorCode'],
  trace_records: ['runId', 'workflowVersionId', 'startedAt', 'endedAt', 'status', 'eventCount'],
  payload_references: ['runId', 'storageKey', 'contentType', 'byteSize', 'redacted', 'sha256', 'retentionExpiresAt'],
  evaluation_suites: ['workspaceId', 'name'],
  evaluation_cases: ['suiteId', 'name', 'scenario'],
  evaluation_runs: ['suiteId', 'state', 'startedAt', 'endedAt'],
  evaluation_results: ['runId', 'caseId', 'agentVersionId', 'passed', 'latencyMs', 'tokens', 'costUsd', 'retries', 'failureReason', 'errorClass'],
  memory_records: ['workspaceId', 'scope', 'ownerId', 'source', 'content', 'retentionDays', 'accessScope', 'validationStatus', 'deletionPolicy'],
  context_sources: ['workspaceId', 'name', 'kind', 'state', 'documentCount', 'chunkCount', 'retentionDays'],
  context_documents: ['sourceId', 'title', 'contentType', 'byteSize', 'checksum', 'state', 'chunkCount', 'qualityScore'],
  approvals: ['runId', 'nodeId', 'toolId', 'operation', 'fingerprint', 'requestedBy', 'requestedAt', 'expiresAt', 'state', 'decidedBy', 'decidedAt', 'policyVersion', 'requiredApprovals'],
  audit_events: ['actorId', 'actorType', 'action', 'targetType', 'targetId', 'outcome', 'occurredAt', 'correlationId'],
  collaboration_sessions: ['workspaceId', 'name', 'createdBy', 'revision'],
  comments: ['sessionId', 'authorId', 'nodeId', 'edgeId', 'body', 'resolvedAt'],
  annotations: ['sessionId', 'authorId', 'nodeId', 'body', 'position'],
  sync_conflicts: ['sessionId', 'resourceType', 'resourceId', 'clientRevision', 'serverRevision', 'state', 'proposedBy', 'resolvedAt', 'resolution'],
  usage_records: ['workspaceId', 'runId', 'agentRunId', 'provider', 'model', 'promptTokens', 'completionTokens', 'totalTokens', 'costUsd', 'pricingConfigVersion', 'occurredAt'],
  notifications: ['userId', 'kind', 'title', 'body', 'severity', 'readAt', 'link'],
  organization_settings: ['key'],
  sessions: ['userId', 'refreshTokenHash', 'expiresAt', 'revokedAt', 'ip'],
  idempotency_keys: ['route', 'key', 'responseStatus'],
  context_chunks: ['sourceId', 'documentId', 'chunkIndex'],
};

const CAMEL_PATTERN = /([a-z0-9])([A-Z])/g;

export function camelToSnake(field: string): string {
  return field.replace(CAMEL_PATTERN, '$1_$2').toLowerCase();
}

export function scalarColumns(table: string): readonly string[] {
  return SCALAR_COLUMNS[table] ?? [];
}

export function isScalarColumn(table: string, field: string): boolean {
  return scalarColumns(table).includes(field);
}
