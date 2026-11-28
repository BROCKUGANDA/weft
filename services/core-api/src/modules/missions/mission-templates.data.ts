import type { RunMode } from '@weft/shared-types';

/**
 * The 10 built-in mission templates from the WEFT product spec, as data.
 * These are the only sanctioned starting points for mission creation; the
 * runtime never invents additional template semantics.
 */
export interface MissionTemplateSpec {
  objective: string;
  desiredOutputs: string[];
  constraints: string[];
  allowedToolIds: string[];
  budget: { amountUsd: number; currency: 'USD'; deadlineMinutes?: number };
  riskProfile: 'low' | 'medium' | 'high';
  approvalRequirements: { required: boolean; requiredApprovals: number; roles: string[] };
  executionMode: RunMode;
  suggestedAgentRoles: string[];
}

export interface MissionTemplateDefinition {
  key: string;
  name: string;
  category: string;
  description: string;
  template: MissionTemplateSpec;
}

export const BUILTIN_MISSION_TEMPLATES: readonly MissionTemplateDefinition[] = [
  {
    key: 'security-incident-investigation',
    name: 'Security Incident Investigation',
    category: 'security',
    description:
      'Triage a security signal, collect corroborating evidence, verify the hypothesis and produce an incident report with containment recommendations.',
    template: {
      objective:
        'Investigate the reported security incident, gather and verify evidence across the affected systems, and produce an incident report with containment recommendations.',
      desiredOutputs: ['incident.timeline', 'incident.evidence', 'incident.recommendations'],
      constraints: ['Read-only access to production telemetry', 'All conclusions must cite collected evidence'],
      allowedToolIds: ['github.search_code', 'github.list_prs', 'postgres.query', 'web.search', 'document.retrieve'],
      budget: { amountUsd: 10, currency: 'USD', deadlineMinutes: 240 },
      riskProfile: 'medium',
      approvalRequirements: { required: true, requiredApprovals: 1, roles: ['admin', 'operator'] },
      executionMode: 'simulation',
      suggestedAgentRoles: ['security_investigation', 'research', 'verification', 'reporting'],
    },
  },
  {
    key: 'repository-review',
    name: 'Repository Review',
    category: 'developer_tools',
    description:
      'Review a repository or pull request for correctness, security and maintainability with structured findings and severity ratings.',
    template: {
      objective:
        'Review the target repository or pull request for correctness, security vulnerabilities and maintainability issues, and produce structured findings with severity ratings.',
      desiredOutputs: ['review.findings', 'review.summary'],
      constraints: ['No writes to the repository', 'Each finding must reference a file and line'],
      allowedToolIds: ['github.search_code', 'github.list_prs', 'gitlab.list_merge_requests', 'git.read_file'],
      budget: { amountUsd: 5, currency: 'USD', deadlineMinutes: 120 },
      riskProfile: 'low',
      approvalRequirements: { required: false, requiredApprovals: 1, roles: [] },
      executionMode: 'simulation',
      suggestedAgentRoles: ['code_review', 'analysis', 'reporting'],
    },
  },
  {
    key: 'research-evidence-synthesis',
    name: 'Research and Evidence Synthesis',
    category: 'research',
    description:
      'Answer a research question by retrieving sources, extracting claims, verifying them against independent evidence and synthesizing a cited answer.',
    template: {
      objective:
        'Answer the research question by retrieving sources, extracting and cross-checking claims, and synthesizing a fully cited answer with confidence levels.',
      desiredOutputs: ['research.answer', 'research.sources', 'research.confidence'],
      constraints: ['Every claim must carry a citation', 'Conflicting evidence must be reported, not resolved silently'],
      allowedToolIds: ['web.search', 'document.retrieve', 'knowledge.query'],
      budget: { amountUsd: 8, currency: 'USD', deadlineMinutes: 180 },
      riskProfile: 'low',
      approvalRequirements: { required: false, requiredApprovals: 1, roles: [] },
      executionMode: 'simulation',
      suggestedAgentRoles: ['research', 'verification', 'knowledge', 'reporting'],
    },
  },
  {
    key: 'document-intelligence',
    name: 'Document Intelligence',
    category: 'data',
    description:
      'Ingest a document set, extract structured fields, validate extraction against the schema and deliver a normalized dataset.',
    template: {
      objective:
        'Ingest the document set, extract the structured fields defined by the target schema, validate extraction quality and deliver a normalized dataset with provenance.',
      desiredOutputs: ['documents.fields', 'documents.quality_report'],
      constraints: ['Extraction must cite the source page or region', 'Low-confidence extractions must be flagged'],
      allowedToolIds: ['object_storage.read', 'csv.import', 'json.import', 'document.retrieve'],
      budget: { amountUsd: 6, currency: 'USD', deadlineMinutes: 240 },
      riskProfile: 'low',
      approvalRequirements: { required: false, requiredApprovals: 1, roles: [] },
      executionMode: 'simulation',
      suggestedAgentRoles: ['extraction', 'verification', 'analysis'],
    },
  },
  {
    key: 'compliance-evidence-collection',
    name: 'Compliance Evidence Collection',
    category: 'governance',
    description:
      'Collect audit-ready evidence for a compliance control, verify completeness and produce an evidence binder ready for reviewer sign-off.',
    template: {
      objective:
        'Collect audit-ready evidence for the specified compliance control, verify completeness against the control checklist and produce an evidence binder for reviewer sign-off.',
      desiredOutputs: ['compliance.evidence_binder', 'compliance.gaps'],
      constraints: ['Evidence must be immutable and traceable', 'Gaps must be explicit, never back-filled'],
      allowedToolIds: ['github.search_code', 'postgres.query', 'document.retrieve', 'object_storage.read'],
      budget: { amountUsd: 10, currency: 'USD', deadlineMinutes: 480 },
      riskProfile: 'medium',
      approvalRequirements: { required: true, requiredApprovals: 2, roles: ['admin', 'owner'] },
      executionMode: 'prepared',
      suggestedAgentRoles: ['extraction', 'verification', 'reporting'],
    },
  },
  {
    key: 'data-quality-investigation',
    name: 'Data Quality Investigation',
    category: 'data',
    description:
      'Investigate a suspected data quality problem: profile the data, isolate anomalies, test hypotheses and report root causes.',
    template: {
      objective:
        'Investigate the suspected data quality problem: profile the affected dataset, isolate anomalies, test root-cause hypotheses and report findings with suggested fixes.',
      desiredOutputs: ['data.quality_findings', 'data.root_causes'],
      constraints: ['No destructive queries', 'Queries must be bounded in cost'],
      allowedToolIds: ['postgres.query', 'csv.import', 'json.import'],
      budget: { amountUsd: 8, currency: 'USD', deadlineMinutes: 180 },
      riskProfile: 'medium',
      approvalRequirements: { required: false, requiredApprovals: 1, roles: [] },
      executionMode: 'simulation',
      suggestedAgentRoles: ['analysis', 'verification', 'reporting'],
    },
  },
  {
    key: 'customer-support-triage',
    name: 'Customer Support Triage',
    category: 'communication',
    description:
      'Triage an inbound support ticket queue, classify issues, draft responses for the common cases and route the rest with a summary.',
    template: {
      objective:
        'Triage the inbound support tickets, classify issues by category and severity, draft responses for common cases and route the remainder with a summary.',
      desiredOutputs: ['support.classifications', 'support.drafts', 'support.routing'],
      constraints: ['Drafts require reviewer approval before sending', 'Never send messages directly to customers'],
      allowedToolIds: ['slack.post_message', 'email.draft', 'knowledge.query'],
      budget: { amountUsd: 5, currency: 'USD', deadlineMinutes: 120 },
      riskProfile: 'low',
      approvalRequirements: { required: true, requiredApprovals: 1, roles: ['reviewer', 'operator'] },
      executionMode: 'prepared',
      suggestedAgentRoles: ['routing', 'analysis', 'reporting'],
    },
  },
  {
    key: 'market-intelligence',
    name: 'Market Intelligence',
    category: 'research',
    description:
      'Collect and reconcile market signals about a topic, verify source quality and produce a briefing with cited evidence.',
    template: {
      objective:
        'Collect market signals about the target topic across public sources, reconcile conflicting reports and produce a briefing with cited, quality-scored evidence.',
      desiredOutputs: ['market.briefing', 'market.sources'],
      constraints: ['Sources must be quality-scored', 'Paywalled content must not be reproduced'],
      allowedToolIds: ['web.search', 'document.retrieve', 'webhook.call'],
      budget: { amountUsd: 8, currency: 'USD', deadlineMinutes: 240 },
      riskProfile: 'low',
      approvalRequirements: { required: false, requiredApprovals: 1, roles: [] },
      executionMode: 'simulation',
      suggestedAgentRoles: ['research', 'verification', 'reporting'],
    },
  },
  {
    key: 'automated-reporting',
    name: 'Automated Reporting',
    category: 'data',
    description:
      'Assemble a recurring report from defined data sources, apply the house template and prepare it for human review before distribution.',
    template: {
      objective:
        'Assemble the recurring report from the defined data sources, apply the house template and prepare the draft for human review before any distribution.',
      desiredOutputs: ['report.draft', 'report.data_appendix'],
      constraints: ['Distribution requires approval', 'Numbers must reconcile with source queries'],
      allowedToolIds: ['postgres.query', 'rest_api.call', 'object_storage.read'],
      budget: { amountUsd: 4, currency: 'USD', deadlineMinutes: 60 },
      riskProfile: 'low',
      approvalRequirements: { required: true, requiredApprovals: 1, roles: ['reviewer'] },
      executionMode: 'prepared',
      suggestedAgentRoles: ['extraction', 'reporting', 'verification'],
    },
  },
  {
    key: 'software-release-review',
    name: 'Software Release Review',
    category: 'developer_tools',
    description:
      'Verify a release candidate against its checklist: changelog, tests, migrations, rollout plan and rollback readiness.',
    template: {
      objective:
        'Verify the release candidate against the release checklist: changelog completeness, test status, migration safety, rollout plan and rollback readiness, then recommend go/no-go.',
      desiredOutputs: ['release.checklist', 'release.recommendation'],
      constraints: ['Recommendation must list every unverified item', 'No deployment actions are permitted'],
      allowedToolIds: ['github.list_prs', 'github.search_code', 'rest_api.call', 'web.search'],
      budget: { amountUsd: 6, currency: 'USD', deadlineMinutes: 120 },
      riskProfile: 'medium',
      approvalRequirements: { required: true, requiredApprovals: 1, roles: ['admin'] },
      executionMode: 'prepared',
      suggestedAgentRoles: ['code_review', 'verification', 'reporting'],
    },
  },
];
