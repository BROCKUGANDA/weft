/**
 * Client-side mirrors for response payloads that the API contract names
 * (`response` column) but `@weft/shared-types` does not (yet) declare as types.
 *
 * These live in ONE file so they can be reviewed and upstreamed into
 * `@weft/shared-types`; nothing here invents identifiers or enums — every field
 * references canonical vocabulary.
 */

import type {
  AgentVersionId,
  ConnectorCategory,
  ConnectorState,
  EvaluationType,
  Membership,
  MissionId,
  MissionVersionId,
  Organization,
  OrgRole,
  OrganizationPolicy,
  RunState,
  UsageRecordId,
  WorkflowRunId,
  WorkflowVersion,
} from '@weft/shared-types';
import type { EventEnvelope } from '@weft/event-protocol';

// ------------------------------------------------------------------- auth

export interface Session {
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  expiresAt: string;
  correlationId: string;
}

export interface UserProfile {
  id: string;
  displayName: string;
  email: string;
  memberships: Array<{ organization: Organization; role: OrgRole }>;
}

// ---------------------------------------------------------------- mission

export interface MissionTemplate {
  id: string;
  name: string;
  description: string;
  objectiveSeed: string;
  suggestedOutputs: string[];
  suggestedConstraints: string[];
}

// ---------------------------------------------------------------- workflows

/**
 * Workflow list summary. The contract returns `WorkflowDefinition[]`; the
 * definition metadata mirrors the fields a workflow version already carries.
 */
export interface WorkflowDefinitionSummary {
  id: string;
  workspaceId: string;
  name: string;
  description: string;
  latestVersionId: string;
  version: number;
  status: WorkflowVersion['status'];
  updatedAt: string;
  createdBy: string;
}

// ---------------------------------------------------------------- replays

export interface Checkpoint {
  id: string;
  runId: WorkflowRunId;
  sequence: number;
  nodeId: string;
  createdAt: string;
  retryable: boolean;
  note?: string;
}

export interface ReplayTimeline {
  runId: WorkflowRunId;
  startedAt: string;
  endedAt?: string;
  events: EventEnvelope[];
  checkpoints: Checkpoint[];
}

// ---------------------------------------------------------------- evaluations

export interface EvaluationComparison {
  evaluationRunId: string;
  candidates: Array<{ label: string; agentVersionId: AgentVersionId; model?: string }>;
  /** One metric row per evaluation type scored in the run. */
  metrics: Array<{
    type: EvaluationType;
    higherIsBetter: boolean;
    byCandidate: Record<string, number>;
    winner?: string;
  }>;
  cases: Array<{
    caseId: string;
    caseName: string;
    byCandidate: Record<
      string,
      {
        passed: boolean;
        score: number;
        latencyMs: number;
        costUsd: number;
        evidence: string[];
        failureReason?: string;
      }
    >;
  }>;
}

// ---------------------------------------------------------------- connectors

export interface ConnectorCatalogEntry {
  provider: string;
  displayName: string;
  category: ConnectorCategory;
  description: string;
  authKinds: Array<'oauth2' | 'api_key' | 'service_account' | 'none'>;
  scopes: string[];
}

export interface ConnectorTestResult {
  connectorId: string;
  ok: boolean;
  latencyMs: number;
  checkedAt: string;
  detail: string;
  /** True only when a real probe GET was issued to the provider endpoint. */
  checked?: boolean;
  /** Probe outcome when `checked` is true. */
  reachable?: boolean;
}

export interface ConnectorUsage {
  connectorId: string;
  windowDays: number;
  callCount: number;
  failureCount: number;
  failureRate: number;
  lastUsedAt?: string;
}

// ---------------------------------------------------------------- payloads

/** Redacted payload body fetched through `GET /runs/{runId}/payloads/{id}`. */
export interface Payload {
  id: string;
  contentType: string;
  redacted: boolean;
  content: unknown;
}

// -------------------------------------------------------------- collaboration

export interface CollaborationSession {
  id: string;
  organizationId: string;
  workspaceId: string;
  subject: string;
  openedBy: string;
  openedAt: string;
  participants: Array<{ userId: string; displayName: string; role: string; lastSeenAt: string }>;
}

export interface SyncConflict {
  id: string;
  sessionId: string;
  subject: string;
  subjectId: string;
  kind: 'revision' | 'field' | 'delete';
  serverRevision: number;
  clientRevision: number;
  description: string;
  detectedAt: string;
  resolvedAt?: string;
  resolvedBy?: string;
}

// ---------------------------------------------------------------- platform

export interface Health {
  status: 'ok' | 'degraded' | 'down';
  version: string;
  uptimeSeconds: number;
  dependencies: Array<{ name: string; state: 'ok' | 'degraded' | 'down'; latencyMs?: number }>;
  correlationId: string;
}

// ---------------------------------------------------------------- usage

export interface UsageSummary {
  windowDays: number;
  totalCostUsd: number;
  totalTokens: number;
  promptTokens: number;
  completionTokens: number;
  runCount: number;
  daily: Array<{ date: string; costUsd: number; tokens: number }>;
  byWorkspace: Array<{ workspaceId: string; name: string; costUsd: number; tokens: number }>;
  topAgents: Array<{ agentId: string; name: string; costUsd: number; tokens: number }>;
  pricingConfigVersion: string;
}

export interface AuditExport {
  format: 'jsonl';
  recordCount: number;
  content: Array<Record<string, unknown>>;
}

// ---------------------------------------------------------------- notifications
// The REST contract has no notification listing endpoint yet (notifications are
// delivered over the event stream). The demo fixtures exist so the UI can be
// built and reviewed before the contract grows.

// ------------------------------------------------------------------- billing

export type BillingPlanId = 'trial' | 'pro';
export type BillingStatus = 'trialing' | 'active' | 'past_due' | 'canceled' | 'expired';

export interface BillingPlan {
  id: 'pro';
  name: string;
  priceUsd: number;
  interval: 'month';
  description: string;
  features: string[];
}

export interface BillingView {
  organizationId: string;
  plan: BillingPlanId;
  status: BillingStatus;
  trialEndsAt?: string;
  currentPeriodEnd?: string;
  trialDaysLeft: number;
  accessAllowed: boolean;
  accessReason?: 'trial_expired' | 'past_due';
  plans: BillingPlan[];
  paymentProvider: 'paystack' | 'unconfigured';
}

export interface BillingCheckout {
  reference: string;
  authorizationUrl?: string;
  configured: boolean;
}

export type { Membership, MissionId, MissionVersionId, OrganizationPolicy, RunState, UsageRecordId, WorkflowRunId };
