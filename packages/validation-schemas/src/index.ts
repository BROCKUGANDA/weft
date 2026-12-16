/**
 * Runtime validation schemas for every WEFT API boundary.
 *
 * These mirror `@weft/shared-types` and are the single validation authority for
 * the NestJS API, the Python runtime and the Unity/Studio clients (which
 * consume the JSON Schema derived from these definitions).
 *
 * Convention: when a field has an object-level `.default(...)`, the object's
 * inner fields must not declare their own defaults. That keeps the zod input
 * type and the supplied default literal structurally identical.
 */

import { z } from 'zod';

// ---------------------------------------------------------------- primitives

export const idSchema = z.string().regex(/^[a-z]{2,8}_[0-9A-HJKMNP-TV-Z]{26}$/, 'Invalid WEFT identifier');

export const organizationIdSchema = idSchema.refine((v) => v.startsWith('org_'), 'Not an organization id');
export const workspaceIdSchema = idSchema.refine((v) => v.startsWith('wsp_'), 'Not a workspace id');
export const missionIdSchema = idSchema.refine((v) => v.startsWith('mis_'), 'Not a mission id');
export const agentIdSchema = idSchema.refine((v) => v.startsWith('agt_'), 'Not an agent id');
export const agentVersionIdSchema = idSchema.refine((v) => v.startsWith('agv_'), 'Not an agent version id');
export const workflowVersionIdSchema = idSchema.refine((v) => v.startsWith('wfv_'), 'Not a workflow version id');
export const runIdSchema = idSchema.refine((v) => v.startsWith('run_'), 'Not a run id');
export const connectorInstanceIdSchema = idSchema.refine((v) => v.startsWith('cnx_'), 'Not a connector instance id');

export const isoDateSchema = z.string().datetime();

export const executionLevelSchema = z.enum(['observe', 'prepare', 'review', 'execute']);
export const runModeSchema = z.enum(['simulation', 'prepared', 'authorized']);
export const riskSchema = z.enum(['none', 'low', 'medium', 'high', 'critical']);
export const runStateSchema = z.enum([
  'queued',
  'initializing',
  'planning',
  'running',
  'waiting_for_input',
  'waiting_for_approval',
  'retrying',
  'paused',
  'completed',
  'failed',
  'cancelled',
  'expired',
]);
export const agentLifecycleSchema = z.enum([
  'draft',
  'configured',
  'validated',
  'testing',
  'approved',
  'published',
  'suspended',
  'archived',
]);
export const orgRoleSchema = z.enum(['owner', 'admin', 'operator', 'reviewer', 'viewer']);

// ------------------------------------------------------------------ missions

/** Base shape, exported so PATCH endpoints can derive a safe partial schema. */
export const missionSpecBaseSchema = z
  .object({
    objective: z.string().min(12, 'Objective must be at least 12 characters').max(4000),
    desiredOutputs: z.array(z.string().min(1)).min(1).max(10),
    constraints: z.array(z.string().min(1)).max(25).default([]),
    availableSources: z.array(z.string().min(1)).max(50).default([]),
    allowedToolIds: z.array(z.string().min(1)).max(100).default([]),
    budget: z
      .object({
        amountUsd: z.number().positive().max(10000),
        currency: z.literal('USD'),
        deadlineMinutes: z.number().int().positive().max(10080).optional(),
      })
      .default({ amountUsd: 5, currency: 'USD' }),
    riskProfile: z.enum(['low', 'medium', 'high']).default('medium'),
    approvalRequirements: z
      .object({
        required: z.boolean(),
        requiredApprovals: z.number().int().min(1).max(5),
        roles: z.array(z.string().min(1)),
      })
      .default({ required: false, requiredApprovals: 1, roles: [] }),
    executionMode: runModeSchema.default('simulation'),
    workspaceId: workspaceIdSchema,
  });

export const missionSpecSchema = missionSpecBaseSchema.superRefine((value, ctx) => {
  if (value.approvalRequirements.required && value.approvalRequirements.roles.length === 0) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['approvalRequirements', 'roles'],
      message: 'Approval roles are required when approval is enabled',
    });
  }
  if (value.riskProfile === 'high' && value.executionMode === 'authorized') {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['executionMode'],
      message: 'High-risk missions may not start directly in authorized mode',
    });
  }
});

export type MissionSpecInput = z.infer<typeof missionSpecSchema>;

// -------------------------------------------------------------------- agents

export const modelSettingsSchema = z.object({
  provider: z.string().min(2),
  model: z.string().min(1),
  temperature: z.number().min(0).max(2).optional(),
  topP: z.number().min(0).max(1).optional(),
  maxOutputTokens: z.number().int().min(64).max(200000).optional(),
  reasoningEffort: z.enum(['low', 'medium', 'high']).optional(),
  stopSequences: z.array(z.string()).max(8).optional(),
  structuredOutputs: z.boolean().optional(),
  seed: z.number().int().optional(),
});

export const agentConfigSchema = z.object({
  name: z.string().min(2).max(120),
  description: z.string().min(2).max(2000),
  role: z.enum([
    'research',
    'analysis',
    'verification',
    'extraction',
    'planning',
    'monitoring',
    'security_investigation',
    'code_review',
    'knowledge',
    'reporting',
    'routing',
    'custom',
  ]),
  roleTitle: z.string().min(2).max(120),
  systemInstructions: z.string().min(10, 'Agent needs meaningful system instructions').max(20000),
  model: modelSettingsSchema,
  allowedToolIds: z.array(z.string()).max(200).default([]),
  toolPolicy: z
    .object({
      allowUnlistedTools: z.boolean(),
      requireExplicitToolApproval: z.boolean(),
      maxCallsPerRun: z.number().int().min(1).max(1000),
    })
    .default({ allowUnlistedTools: false, requireExplicitToolApproval: true, maxCallsPerRun: 50 }),
  dataPermissions: z
    .array(
      z.object({
        resource: z.string().min(1),
        actions: z.array(z.enum(['read', 'write', 'delete', 'execute'])).min(1),
        maxExecutionLevel: executionLevelSchema,
        expiresAt: isoDateSchema.optional(),
      }),
    )
    .default([]),
  contextPolicy: z
    .object({
      sources: z.array(z.string()),
      maxChunksPerRetrieval: z.number().int().min(1).max(200),
      maxContextTokens: z.number().int().min(256).max(1000000),
      enforceAccessScope: z.boolean(),
      requireCitations: z.boolean(),
      minimumSourceQuality: z.number().min(0).max(1).optional(),
      maxAgeDays: z.number().int().min(1).optional(),
    })
    .default({
      sources: [],
      maxChunksPerRetrieval: 12,
      maxContextTokens: 32000,
      enforceAccessScope: true,
      requireCitations: true,
    }),
  memoryPolicy: z
    .object({
      scopes: z.array(z.enum(['mission', 'run', 'agent', 'organization', 'approved_reusable'])).min(1),
      writePolicy: z.enum(['none', 'on_success', 'always']),
      maxRecords: z.number().int().min(1).max(100000),
      retentionDays: z.number().int().min(1).max(3650).optional(),
      requireValidationForPromotion: z.boolean(),
    })
    .default({
      scopes: ['run'],
      writePolicy: 'on_success',
      maxRecords: 1000,
      requireValidationForPromotion: true,
    }),
  tokenLimits: z
    .object({
      contextTokens: z.number().int().min(256).max(2000000),
      maxOutputTokens: z.number().int().min(64).max(200000),
      perRunTokenBudget: z.number().int().min(100).optional(),
    })
    .default({ contextTokens: 128000, maxOutputTokens: 8192 }),
  timeouts: z
    .object({
      requestTimeoutMs: z.number().int().min(1000).max(600000),
      totalRunTimeoutMs: z.number().int().min(1000).max(3600000),
      cancellationGraceMs: z.number().int().min(0).max(120000),
    })
    .default({ requestTimeoutMs: 120000, totalRunTimeoutMs: 600000, cancellationGraceMs: 15000 }),
  retryPolicy: z
    .object({
      maxAttempts: z.number().int().min(1).max(10),
      initialDelayMs: z.number().int().min(0).max(60000),
      backoffFactor: z.number().min(1).max(10),
      maxDelayMs: z.number().int().min(0).max(600000),
      retryOn: z.array(z.string()),
    })
    .default({
      maxAttempts: 3,
      initialDelayMs: 1000,
      backoffFactor: 2,
      maxDelayMs: 60000,
      retryOn: ['provider_timeout', 'rate_limited', 'tool_unavailable'],
    }),
  costBudget: z
    .object({
      maxCostUsd: z.number().positive().max(1000),
      currency: z.literal('USD'),
      warnAtPercent: z.number().min(1).max(100),
    })
    .default({ maxCostUsd: 2, currency: 'USD', warnAtPercent: 80 }),
  outputSchema: z
    .object({
      format: z.enum(['json', 'text', 'markdown']),
      schema: z.record(z.unknown()),
      requireSchemaValid: z.boolean(),
    })
    .default({ format: 'json', schema: {}, requireSchemaValid: true }),
  evaluationProfileId: z.string().optional(),
  maxRisk: riskSchema.optional(),
});

export type AgentConfigInput = z.infer<typeof agentConfigSchema>;

// ----------------------------------------------------------------- workflows

export const positionSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
  z: z.number().finite(),
});

export const workflowNodeKindSchema = z.enum([
  'agent',
  'tool',
  'trigger',
  'input',
  'output',
  'context_source',
  'memory',
  'transform',
  'condition',
  'parallel_branch',
  'join',
  'verification_gate',
  'approval_gate',
  'delay',
  'retry',
  'exception_handler',
  'end',
]);

export const edgeTypeSchema = z.enum(['data', 'control', 'approval', 'error', 'memory']);

export const workflowNodeSchema = z
  .object({
    id: idSchema,
    kind: workflowNodeKindSchema,
    name: z.string().min(1).max(160),
    position: positionSchema,
    description: z.string().max(2000).optional(),
    outputSchema: z.record(z.unknown()).optional(),
    inputSchema: z.record(z.unknown()).optional(),
    executionLevel: executionLevelSchema.optional(),
    risk: riskSchema.optional(),
    timeoutMs: z.number().int().min(100).max(3600000).optional(),
    retryable: z.boolean().optional(),
    maxRetries: z.number().int().min(0).max(10).optional(),
    config: z.record(z.unknown()).optional(),
  })
  .passthrough();

export const workflowEdgeSchema = z.object({
  id: idSchema,
  sourceId: idSchema,
  targetId: idSchema,
  type: edgeTypeSchema,
  sourcePort: z.string().min(1).max(64),
  targetPort: z.string().min(1).max(64),
  transform: z
    .object({
      type: z.enum(['template', 'json_path', 'map']),
      expression: z.string().max(4000).optional(),
      mapping: z.record(z.string()).optional(),
    })
    .optional(),
  requiredExecutionLevel: executionLevelSchema.optional(),
  schemaName: z.string().max(160).optional(),
  validation: z.enum(['valid', 'invalid', 'unchecked']).default('unchecked'),
  validationMessage: z.string().max(2000).optional(),
  version: z.number().int().min(1).default(1),
});

export const workflowGraphSchema = z.object({
  nodes: z.array(workflowNodeSchema).max(2000),
  edges: z.array(workflowEdgeSchema).max(4000),
});

export const saveWorkflowSchema = z.object({
  workspaceId: workspaceIdSchema,
  name: z.string().min(2).max(160),
  graph: workflowGraphSchema,
  baseRevision: z.number().int().nonnegative().optional(),
  notes: z.string().max(2000).optional(),
});

// ---------------------------------------------------------------- connectors

export const connectConnectorSchema = z.object({
  workspaceId: workspaceIdSchema,
  provider: z.string().min(2).max(64),
  displayName: z.string().min(1).max(120),
  category: z.enum(['developer_tools', 'communication', 'data', 'research', 'model_provider']),
  auth: z
    .object({
      kind: z.enum(['oauth2', 'api_key', 'service_account', 'none']),
      /** Secret material is accepted once, stored in the secret manager, never returned. */
      secret: z.string().min(1).optional(),
      oauthCode: z.string().min(1).optional(),
      redirectUri: z.string().url().optional(),
      scopes: z.array(z.string()).default([]),
    })
    .superRefine((value, ctx) => {
      if (value.kind === 'api_key' && !value.secret) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['secret'], message: 'API key required' });
      }
      if (value.kind === 'oauth2' && !value.oauthCode && !value.redirectUri) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['oauthCode'],
          message: 'OAuth code or redirect URI required',
        });
      }
    }),
});

// ------------------------------------------------------------------- runs

export const startRunSchema = z.object({
  workflowVersionId: workflowVersionIdSchema,
  missionId: missionIdSchema.optional(),
  mode: runModeSchema.default('simulation'),
  inputs: z.record(z.unknown()).default({}),
  idempotencyKey: z.string().min(8).max(200).optional(),
});

export const controlRunSchema = z.object({
  action: z.enum(['pause', 'resume', 'cancel', 'retry_from_checkpoint']),
  reason: z.string().max(2000).optional(),
  checkpointId: z.string().optional(),
});

// --------------------------------------------------------------- approvals

export const approvalDecisionSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  note: z.string().max(2000).optional(),
  /** Must match the fingerprint the approver was shown. */
  operationFingerprint: z.string().min(1),
});

// ---------------------------------------------------------------- billing

export const billingPlanSchema = z.enum(['pro']);

export const billingCheckoutSchema = z.object({
  plan: billingPlanSchema.default('pro'),
});

export const billingVerifySchema = z.object({
  reference: z.string().min(6).max(120),
});

// ------------------------------------------------------------- evaluations

export const evaluationSuiteSchema = z.object({
  workspaceId: workspaceIdSchema,
  name: z.string().min(2).max(160),
  description: z.string().max(2000).default(''),
  cases: z
    .array(
      z.object({
        name: z.string().min(2).max(160),
        scenario: z
          .enum([
            'standard',
            'missing_context',
            'conflicting_evidence',
            'invalid_source_content',
            'prompt_injection',
            'tool_failure',
            'provider_timeout',
            'rate_limiting',
            'malformed_tool_output',
            'unauthorized_action_attempt',
          ])
          .default('standard'),
        input: z.record(z.unknown()).default({}),
        expected: z.record(z.unknown()).optional(),
        assertions: z
          .array(
            z.object({
              type: z.string().min(1),
              target: z.string().optional(),
              comparator: z.enum(['eq', 'gte', 'lte', 'contains', 'not_contains', 'matches']),
              threshold: z.number().optional(),
              weight: z.number().min(0).max(100).default(1),
            }),
          )
          .min(1),
      }),
    )
    .min(1)
    .max(500),
});

export const evaluationRunSchema = z.object({
  suiteId: idSchema,
  candidates: z
    .array(
      z.object({
        label: z.string().min(1).max(120),
        agentVersionId: agentVersionIdSchema,
        model: z.string().optional(),
      }),
    )
    .min(1)
    .max(20),
});

// ------------------------------------------------------------------ common

export const paginationQuerySchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  search: z.string().max(200).optional(),
  sort: z.string().max(64).optional(),
  order: z.enum(['asc', 'desc']).default('asc'),
});

export const idParamSchema = z.object({ id: idSchema });

export const errorResponseSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    severity: z.string(),
    correlationId: z.string(),
    occurredAt: isoDateSchema,
    retryable: z.boolean(),
    recovery: z.string().optional(),
    details: z.record(z.unknown()).optional(),
  }),
});

export const successResponseSchema = <T extends z.ZodTypeAny>(data: T) =>
  z.object({ data, correlationId: z.string() });
