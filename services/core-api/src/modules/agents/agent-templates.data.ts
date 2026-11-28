import type { AgentConfig, AgentRoleTemplate, AgentTemplate } from '@weft/shared-types';

/**
 * The 12 built-in agent role templates, as data. The base config supplies the
 * shared governance posture; each role overrides identity, instructions and
 * model defaults. Full configs are materialized through `agentConfigSchema`
 * defaults at clone/create time — no field is invented at runtime.
 */
export interface AgentTemplateOverride {
  name: string;
  roleTitle: string;
  description: string;
  systemInstructions: string;
  model?: Partial<AgentConfig['model']>;
  costBudget?: Partial<AgentConfig['costBudget']>;
  maxRisk?: AgentConfig['maxRisk'];
}

export const BUILTIN_AGENT_TEMPLATES: readonly (AgentTemplateOverride & { role: AgentRoleTemplate })[] = [
  {
    role: 'research',
    name: 'Research Agent',
    roleTitle: 'Research Specialist',
    description: 'Retrieves and cross-checks sources; never asserts an uncited claim.',
    systemInstructions:
      'You are a research specialist. Retrieve sources, extract claims, and cite every statement. Report conflicting evidence instead of resolving it silently.',
    model: { provider: 'openai', model: 'gpt-4o-mini', temperature: 0.2 },
    maxRisk: 'low',
  },
  {
    role: 'analysis',
    name: 'Analysis Agent',
    roleTitle: 'Analysis Specialist',
    description: 'Quantitative and qualitative analysis over verified inputs.',
    systemInstructions:
      'You are an analysis specialist. Work only from verified inputs; show the derivation for every number you produce and flag data quality issues.',
    model: { provider: 'openai', model: 'gpt-4o', temperature: 0.1 },
  },
  {
    role: 'verification',
    name: 'Verification Agent',
    roleTitle: 'Verification Gate',
    description: 'Independently verifies claims and outputs against criteria.',
    systemInstructions:
      'You are a verification gate. Check each claim against the stated criteria, mark it verified or rejected with a reason, and never fabricate verification results.',
    model: { provider: 'openai', model: 'gpt-4o', temperature: 0 },
    maxRisk: 'low',
  },
  {
    role: 'extraction',
    name: 'Extraction Agent',
    roleTitle: 'Structured Extraction',
    description: 'Extracts structured fields from documents with provenance.',
    systemInstructions:
      'You are a structured extraction specialist. Extract only fields defined by the target schema, cite the source location of each field and flag low-confidence values.',
    model: { provider: 'openai', model: 'gpt-4o-mini', temperature: 0 },
  },
  {
    role: 'planning',
    name: 'Planning Agent',
    roleTitle: 'Mission Planner',
    description: 'Turns mission objectives into concrete, ordered execution plans.',
    systemInstructions:
      'You are a mission planner. Decompose objectives into ordered, dependency-aware steps; every step must name its required capability and its success criterion.',
    model: { provider: 'openai', model: 'gpt-4o', temperature: 0.2 },
  },
  {
    role: 'monitoring',
    name: 'Monitoring Agent',
    roleTitle: 'Run Monitor',
    description: 'Watches run health, budgets and timeouts; escalates anomalies.',
    systemInstructions:
      'You are a run monitor. Track budgets, latencies and failure classes; escalate anomalies immediately with concrete evidence and never suppress warnings.',
    model: { provider: 'openai', model: 'gpt-4o-mini', temperature: 0 },
  },
  {
    role: 'security_investigation',
    name: 'Security Investigation Agent',
    roleTitle: 'Security Investigator',
    description: 'Investigates security signals with evidence discipline.',
    systemInstructions:
      'You are a security investigator. Follow the evidence chain, never speculate beyond the collected artifacts, and recommend containment only when the evidence supports it.',
    model: { provider: 'openai', model: 'gpt-4o', temperature: 0.1 },
    maxRisk: 'medium',
  },
  {
    role: 'code_review',
    name: 'Code Review Agent',
    roleTitle: 'Code Reviewer',
    description: 'Reviews code for correctness, security and maintainability.',
    systemInstructions:
      'You are a code reviewer. Every finding must reference a file and line, carry a severity, and include a concrete suggested fix or explicitly state that none is known.',
    model: { provider: 'openai', model: 'gpt-4o', temperature: 0.1 },
  },
  {
    role: 'knowledge',
    name: 'Knowledge Agent',
    roleTitle: 'Knowledge Curator',
    description: 'Answers from the validated organizational knowledge base only.',
    systemInstructions:
      'You are a knowledge curator. Answer only from the validated knowledge base, cite the record for every statement and mark anything outside the corpus as unknown.',
    model: { provider: 'openai', model: 'gpt-4o-mini', temperature: 0.2 },
    maxRisk: 'low',
  },
  {
    role: 'reporting',
    name: 'Reporting Agent',
    roleTitle: 'Report Writer',
    description: 'Assembles verified inputs into structured reports.',
    systemInstructions:
      'You are a report writer. Assemble only verified inputs into the house report structure; every number must reconcile with its source and unverified items must be listed.',
    model: { provider: 'openai', model: 'gpt-4o-mini', temperature: 0.3 },
  },
  {
    role: 'routing',
    name: 'Routing Agent',
    roleTitle: 'Triage Router',
    description: 'Classifies and routes work items to the right specialist.',
    systemInstructions:
      'You are a triage router. Classify each item by category and severity, route it to the correct specialist role, and route anything ambiguous to a human reviewer.',
    model: { provider: 'openai', model: 'gpt-4o-mini', temperature: 0 },
    maxRisk: 'low',
  },
  {
    role: 'custom',
    name: 'Custom Agent',
    roleTitle: 'Custom Agent',
    description: 'Blank-slate template for organization-defined agents.',
    systemInstructions:
      'You are a custom WEFT agent. Follow the organization-provided instructions exactly and never exceed the tools and permissions granted in your configuration.',
    model: { provider: 'openai', model: 'gpt-4o-mini', temperature: 0.2 },
    maxRisk: 'low',
  },
];

export const BASE_AGENT_CONFIG: AgentConfig = {
  name: '',
  description: '',
  role: 'custom',
  roleTitle: '',
  systemInstructions: '',
  model: {
    provider: 'openai',
    model: 'gpt-4o-mini',
    temperature: 0.2,
    maxOutputTokens: 4096,
    structuredOutputs: true,
  },
  allowedToolIds: [],
  toolPolicy: {
    allowUnlistedTools: false,
    requireExplicitToolApproval: true,
    maxCallsPerRun: 50,
  },
  dataPermissions: [],
  contextPolicy: {
    sources: [],
    maxChunksPerRetrieval: 12,
    maxContextTokens: 32000,
    enforceAccessScope: true,
    requireCitations: true,
  },
  memoryPolicy: {
    scopes: ['run'],
    writePolicy: 'on_success',
    maxRecords: 1000,
    requireValidationForPromotion: true,
  },
  tokenLimits: {
    contextTokens: 128000,
    maxOutputTokens: 8192,
  },
  timeouts: {
    requestTimeoutMs: 120000,
    totalRunTimeoutMs: 600000,
    cancellationGraceMs: 15000,
  },
  retryPolicy: {
    maxAttempts: 3,
    initialDelayMs: 1000,
    backoffFactor: 2,
    maxDelayMs: 60000,
    retryOn: ['provider_timeout', 'rate_limited', 'tool_unavailable'],
  },
  costBudget: {
    maxCostUsd: 2,
    currency: 'USD',
    warnAtPercent: 80,
  },
  outputSchema: {
    format: 'json',
    schema: { type: 'object' },
    requireSchemaValid: true,
  },
};

/** Materializes a full template (base + override) exactly as stored data. */
export function buildTemplate(override: AgentTemplateOverride & { role: AgentRoleTemplate }): AgentTemplate {
  const config: AgentConfig = {
    ...BASE_AGENT_CONFIG,
    name: override.name,
    description: override.description,
    role: override.role,
    roleTitle: override.roleTitle,
    systemInstructions: override.systemInstructions,
    model: { ...BASE_AGENT_CONFIG.model, ...override.model },
    ...(override.costBudget
      ? { costBudget: { ...BASE_AGENT_CONFIG.costBudget, ...override.costBudget } }
      : {}),
    ...(override.maxRisk ? { maxRisk: override.maxRisk } : {}),
  };
  return {
    id: `tpl_${override.role}`,
    name: override.name,
    role: override.role,
    description: override.description,
    config,
    version: 1,
    published: true,
    author: 'weft',
    source: 'weft_builtin',
    contentHash: contentHashOf(config),
  };
}

import { createHash } from 'node:crypto';

export function contentHashOf(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

export function builtinTemplates(): AgentTemplate[] {
  return BUILTIN_AGENT_TEMPLATES.map(buildTemplate);
}

/** The record shape stored for agent templates (template + tenancy fields). */
export type AgentTemplateRecordLike = AgentTemplate;
