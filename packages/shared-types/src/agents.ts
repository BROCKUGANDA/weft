/**
 * Agent identity, configuration and versioning.
 */

import type {
  AgentId,
  AgentLifecycleState,
  AgentRoleTemplate,
  AgentVersionId,
  ExecutionLevel,
  OrganizationId,
  RiskClassification,
} from './ids.js';
import type { JsonSchemaField } from './workflow.js';

export interface ModelSettings {
  provider: string;
  model: string;
  temperature?: number;
  topP?: number;
  maxOutputTokens?: number;
  /** Reasoning effort hint passed through to providers that support it. */
  reasoningEffort?: 'low' | 'medium' | 'high';
  stopSequences?: string[];
  /** Provider-native structured output mode when available. */
  structuredOutputs?: boolean;
  seed?: number;
}

export interface TokenLimits {
  contextTokens: number;
  maxOutputTokens: number;
  /** Cumulative token ceiling for one agent run. */
  perRunTokenBudget?: number;
}

export interface TimeoutPolicy {
  requestTimeoutMs: number;
  totalRunTimeoutMs: number;
  /** Grace period before a hard kill. */
  cancellationGraceMs: number;
}

export interface RetryPolicy {
  maxAttempts: number;
  initialDelayMs: number;
  backoffFactor: number;
  maxDelayMs: number;
  /** Error classes eligible for retry. */
  retryOn: string[];
}

export interface MemoryPolicy {
  scopes: Array<'mission' | 'run' | 'agent' | 'organization' | 'approved_reusable'>;
  writePolicy: 'none' | 'on_success' | 'always';
  maxRecords: number;
  retentionDays?: number;
  /** Agents may never promote private conversation content to durable memory. */
  requireValidationForPromotion: boolean;
}

export interface ContextPolicy {
  sources: string[];
  maxChunksPerRetrieval: number;
  maxContextTokens: number;
  /** Enforce tenant and role constraints at retrieval time. */
  enforceAccessScope: boolean;
  requireCitations: boolean;
  minimumSourceQuality?: number;
  maxAgeDays?: number;
}

export interface DataPermission {
  /** Resource pattern, e.g. `context:cdoc_*` or `connector:cnx_gitlab`. */
  resource: string;
  actions: Array<'read' | 'write' | 'delete' | 'execute'>;
  /** Maximum execution level this grant supports. */
  maxExecutionLevel: ExecutionLevel;
  expiresAt?: string;
}

export interface AgentConfig {
  name: string;
  description: string;
  role: AgentRoleTemplate;
  roleTitle: string;
  systemInstructions: string;
  model: ModelSettings;
  allowedToolIds: string[];
  toolPolicy: {
    allowUnlistedTools: boolean;
    requireExplicitToolApproval: boolean;
    maxCallsPerRun: number;
  };
  dataPermissions: DataPermission[];
  contextPolicy: ContextPolicy;
  memoryPolicy: MemoryPolicy;
  tokenLimits: TokenLimits;
  timeouts: TimeoutPolicy;
  retryPolicy: RetryPolicy;
  costBudget: {
    maxCostUsd: number;
    currency: 'USD';
    warnAtPercent: number;
  };
  outputSchema: {
    format: 'json' | 'text' | 'markdown';
    schema: JsonSchemaField;
    requireSchemaValid: boolean;
  };
  evaluationProfileId?: string;
  /** Optional risk ceiling inherited from policy. */
  maxRisk?: RiskClassification;
}

export interface Agent {
  id: AgentId;
  organizationId: OrganizationId;
  workspaceId: string;
  name: string;
  role: AgentRoleTemplate;
  lifecycleState: AgentLifecycleState;
  currentVersionId?: AgentVersionId;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  /** Provenance chain for cloned agents. */
  clonedFromAgentId?: AgentId;
  clonedFromVersionId?: AgentVersionId;
  tags: string[];
}

export interface AgentVersion {
  id: AgentVersionId;
  agentId: AgentId;
  version: number;
  status: 'draft' | 'approved' | 'published' | 'deprecated';
  config: AgentConfig;
  configHash: string;
  createdAt: string;
  createdBy: string;
  notes?: string;
}

export interface AgentTemplate {
  id: string;
  name: string;
  role: AgentRoleTemplate;
  description: string;
  config: AgentConfig;
  version: number;
  published: boolean;
  author: string;
  /** Provenance: template may derive from a marketplace package. */
  source?: 'weft_builtin' | 'organization' | 'marketplace' | 'user';
  sourceVersion?: string;
  contentHash: string;
}

export interface ReliabilityMetrics {
  runs: number;
  successRate: number;
  averageLatencyMs: number;
  averageCostUsd: number;
  retryRate: number;
  tokenUsage: { prompt: number; completion: number; total: number };
  lastEvaluatedAt?: string;
}
