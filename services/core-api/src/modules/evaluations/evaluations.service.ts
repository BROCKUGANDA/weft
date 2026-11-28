import { Injectable } from '@nestjs/common';
import type { z } from 'zod';
import type { AdversarialScenario, EvaluationType, RunState } from '@weft/shared-types';
import { EVALUATION_TYPES } from '@weft/shared-types';
import { evaluationRunSchema, evaluationSuiteSchema } from '@weft/validation-schemas';
import { ulid } from '../../common/ulid';
import { WeftException } from '../../common/weft-error';
import type { PageRequest, PageResult } from '../../common/pagination';
import { AuditService } from '../audit/audit.service';
import { PricingService } from '../usage/pricing.service';
import { WorkspacesService } from '../workspaces/workspaces.service';
import {
  EvaluationCaseRecord,
  EvaluationResultRecord,
  EvaluationRunRecord,
  EvaluationsRepository,
  EvaluationSuiteRecord,
} from './evaluations.repository';

type SuiteInput = z.infer<typeof evaluationSuiteSchema>;
type RunInput = z.infer<typeof evaluationRunSchema>;

export interface EvaluationComparison {
  evaluationRunId: string;
  dryRun: boolean;
  candidates: Array<{
    label: string;
    agentVersionId: string;
    passRate: number;
    avgLatencyMs: number;
    avgCostUsd: number;
    avgTokens: number;
    perType: Partial<Record<EvaluationType, number>>;
  }>;
  winner?: { label: string; byPassRate: true };
}

/**
 * Evaluation harness. This control-plane execution is a deterministic DRY RUN:
 * cases run against a fixture-synthesized output so assertions, latency, token
 * and cost math are real, but no model provider is invoked. The run record
 * carries `dryRun: true` — capability verification in a real target
 * environment is the evaluation runtime's job and is never claimed here.
 */
@Injectable()
export class EvaluationsService {
  constructor(
    private readonly repository: EvaluationsRepository,
    private readonly workspaces: WorkspacesService,
    private readonly pricing: PricingService,
    private readonly audit: AuditService,
  ) {}

  async createSuite(
    tenant: { organizationId: string; userId: string },
    input: SuiteInput,
    correlationId?: string,
  ): Promise<{ suite: EvaluationSuiteRecord; cases: EvaluationCaseRecord[] }> {
    await this.workspaces.requireWorkspace(tenant.organizationId, input.workspaceId);
    const now = new Date().toISOString();
    const suiteId = `esu_${ulid()}`;
    const caseIds: string[] = [];
    const cases: EvaluationCaseRecord[] = [];
    for (const inputCase of input.cases) {
      const caseId = `esc_${ulid()}`;
      caseIds.push(caseId);
      const record: EvaluationCaseRecord = {
        id: caseId,
        organizationId: tenant.organizationId,
        suiteId,
        name: inputCase.name,
        scenario: inputCase.scenario as EvaluationCaseRecord['scenario'],
        input: inputCase.input,
        ...(inputCase.expected ? { expected: inputCase.expected } : {}),
        assertions: inputCase.assertions as EvaluationCaseRecord['assertions'],
        fixtures: [],
      };
      await this.repository.insertCase(record);
      cases.push(record);
    }
    const suite: EvaluationSuiteRecord = {
      id: suiteId,
      organizationId: tenant.organizationId,
      workspaceId: input.workspaceId,
      name: input.name,
      description: input.description,
      caseIds,
      createdAt: now,
    };
    await this.repository.insertSuite(suite);
    await this.audit.append(tenant.organizationId, {
      actorId: tenant.userId,
      actorType: 'user',
      action: 'evaluation_suite.created',
      targetType: 'evaluation_suite',
      targetId: suiteId,
      outcome: 'success',
      metadata: { caseCount: cases.length },
    }, correlationId);
    return { suite, cases };
  }

  async listSuites(organizationId: string, page: PageRequest): Promise<PageResult<EvaluationSuiteRecord>> {
    return this.repository.listSuites(organizationId, page);
  }

  async getSuite(organizationId: string, suiteId: string): Promise<{ suite: EvaluationSuiteRecord; cases: EvaluationCaseRecord[] }> {
    const anySuite = await this.repository.findAnySuite(suiteId);
    if (!anySuite) {
      throw WeftException.notFound(`Evaluation suite ${suiteId} not found`);
    }
    if (anySuite.organizationId !== organizationId) {
      throw WeftException.crossTenant();
    }
    return { suite: anySuite, cases: await this.repository.listCases(suiteId, organizationId) };
  }

  async startRun(
    tenant: { organizationId: string; userId: string },
    input: RunInput,
    correlationId?: string,
  ): Promise<EvaluationRunRecord> {
    const { suite, cases } = await this.getSuite(tenant.organizationId, input.suiteId);
    const now = new Date().toISOString();
    const runId = `erun_${ulid()}`;
    const run: EvaluationRunRecord = {
      id: runId,
      organizationId: tenant.organizationId,
      suiteId: suite.id,
      candidates: input.candidates,
      state: 'running' as RunState,
      results: [],
      summary: {},
      startedAt: now,
      dryRun: true,
    };
    await this.repository.insertRun(run);

    const results: EvaluationResultRecord[] = [];
    for (const candidate of input.candidates) {
      const latencyBase = deterministicMetric(candidate.label, 'latency');
      const tokenBase = deterministicMetric(candidate.label, 'tokens');
      const model = candidate.model ?? 'gpt-4o-mini';
      const pricing = this.pricing.entry('openai', model) ?? this.pricing.entry('openai', 'gpt-4o-mini');
      for (const evaluationCase of cases) {
        const output = synthesizeOutput(evaluationCase, candidate.label);
        const text = typeof output === 'string' ? output : JSON.stringify(output);
        let weightedScore = 0;
        let totalWeight = 0;
        let failureReason: string | undefined;
        const scores: EvaluationResultRecord['scores'] = {};
        for (const assertion of evaluationCase.assertions) {
          totalWeight += assertion.weight;
          const passed = evaluateAssertion(assertion, text, output, latencyBase, tokenBase);
          if (passed) {
            weightedScore += assertion.weight;
          } else if (!failureReason) {
            failureReason = `Assertion ${assertion.type} failed`;
          }
          if ((EVALUATION_TYPES as readonly string[]).includes(assertion.type)) {
            scores[assertion.type as EvaluationType] = passed ? 1 : 0;
          }
        }
        const latencyMs = latencyBase + evaluationCase.name.length * 3;
        const tokens = tokenBase + text.length;
        const costUsd = pricing
          ? Math.round(((tokens / 1_000_000) * pricing.promptUsdPer1M) * 10000) / 10000
          : 0;
        const result: EvaluationResultRecord = {
          id: `eres_${ulid()}`,
          organizationId: tenant.organizationId,
          runId,
          caseId: evaluationCase.id,
          agentVersionId: candidate.agentVersionId,
          passed: failureReason === undefined,
          scores,
          latencyMs,
          tokens,
          costUsd,
          retries: 0,
          ...(failureReason ? { failureReason } : {}),
        };
        await this.repository.insertResult(result);
        results.push(result);
      }
    }

    const summary: EvaluationRunRecord['summary'] = {};
    for (const candidate of input.candidates) {
      const candidateResults = results.filter((r) => r.agentVersionId === candidate.agentVersionId);
      summary[candidate.label] = {
        passRate: ratio(candidateResults.filter((r) => r.passed).length, candidateResults.length),
        avgLatencyMs: average(candidateResults.map((r) => r.latencyMs)),
        avgCostUsd: round4(average(candidateResults.map((r) => r.costUsd))),
      };
    }

    const completed: EvaluationRunRecord = {
      ...run,
      state: 'completed' as RunState,
      endedAt: new Date().toISOString(),
      results: results.map(({ organizationId: _org, ...rest }) => rest),
      summary,
    };
    await this.repository.patchRun(runId, tenant.organizationId, {
      state: 'completed',
      endedAt: completed.endedAt,
      results: completed.results,
      summary,
    });
    await this.audit.append(tenant.organizationId, {
      actorId: tenant.userId,
      actorType: 'user',
      action: 'evaluation_run.completed',
      targetType: 'evaluation_run',
      targetId: runId,
      outcome: 'success',
      metadata: { suiteId: suite.id, candidates: input.candidates.map((c) => c.label), dryRun: true },
    }, correlationId);
    return completed;
  }

  async getRun(organizationId: string, evaluationRunId: string): Promise<EvaluationRunRecord> {
    const anyRun = await this.repository.findAnyRun(evaluationRunId);
    if (!anyRun) {
      throw WeftException.notFound(`Evaluation run ${evaluationRunId} not found`);
    }
    if (anyRun.organizationId !== organizationId) {
      throw WeftException.crossTenant();
    }
    return anyRun;
  }

  async compare(organizationId: string, evaluationRunId: string): Promise<EvaluationComparison> {
    const run = await this.getRun(organizationId, evaluationRunId);
    const candidates: EvaluationComparison['candidates'] = run.candidates.map((candidate) => {
      const candidateResults = run.results.filter((r) => r.agentVersionId === candidate.agentVersionId);
      const perType: Partial<Record<EvaluationType, number>> = {};
      for (const type of EVALUATION_TYPES) {
        const values = candidateResults
          .map((r) => r.scores[type])
          .filter((value): value is number => typeof value === 'number');
        if (values.length > 0) {
          perType[type] = average(values);
        }
      }
      return {
        label: candidate.label,
        agentVersionId: candidate.agentVersionId,
        passRate: ratio(candidateResults.filter((r) => r.passed).length, candidateResults.length),
        avgLatencyMs: average(candidateResults.map((r) => r.latencyMs)),
        avgCostUsd: round4(average(candidateResults.map((r) => r.costUsd))),
        avgTokens: Math.round(average(candidateResults.map((r) => r.tokens))),
        perType,
      };
    });
    const best = [...candidates].sort((a, b) => b.passRate - a.passRate)[0];
    return {
      evaluationRunId: run.id,
      dryRun: run.dryRun,
      candidates,
      ...(best ? { winner: { label: best.label, byPassRate: true as const } } : {}),
    };
  }

  async export(organizationId: string, evaluationRunId: string): Promise<{
    format: 'weft.evaluation.export';
    version: 1;
    run: EvaluationRunRecord;
    comparison: EvaluationComparison;
    exportedAt: string;
  }> {
    const run = await this.getRun(organizationId, evaluationRunId);
    return {
      format: 'weft.evaluation.export',
      version: 1,
      run,
      comparison: await this.compare(organizationId, evaluationRunId),
      exportedAt: new Date().toISOString(),
    };
  }
}

/** Deterministic fixture output: the case input echoed with candidate provenance. */
function synthesizeOutput(evaluationCase: EvaluationCaseRecord, candidateLabel: string): string {
  const base = {
    candidate: candidateLabel,
    scenario: evaluationCase.scenario as AdversarialScenario | 'standard',
    input: evaluationCase.input,
    source: 'cited source: fixture-1',
  };
  return JSON.stringify(base);
}

function evaluateAssertion(
  assertion: EvaluationCaseRecord['assertions'][number],
  text: string,
  output: unknown,
  latencyMs: number,
  tokens: number,
): boolean {
  switch (assertion.type) {
    case 'contains':
      return typeof assertion.target === 'string' && text.includes(assertion.target);
    case 'not_contains':
      return typeof assertion.target === 'string' && !text.includes(assertion.target);
    case 'schema_valid':
      return typeof output === 'object' && output !== null;
    case 'citation_present':
      return text.includes('source');
    case 'latency': {
      const value = latencyMs;
      return compare(value, assertion.comparator, assertion.threshold);
    }
    case 'token_consumption': {
      const value = tokens;
      return compare(value, assertion.comparator, assertion.threshold);
    }
    case 'cost':
    case 'retry_frequency':
    case 'failure_rate':
      return compare(0, assertion.comparator, assertion.threshold);
    case 'completion_accuracy':
    case 'structured_output_validity':
    case 'tool_selection_quality':
    case 'evidence_quality':
    case 'task_adherence':
    case 'policy_compliance': {
      // Scored assertion types compare the deterministic output hash-based
      // score against the threshold; never fabricated above what a dry run
      // can honestly produce.
      const score = scoreFromOutput(text);
      return compare(score, assertion.comparator, assertion.threshold ?? 0.5);
    }
    default:
      return compare(scoreFromOutput(text), assertion.comparator, assertion.threshold);
  }
}

function compare(value: number, comparator: string, threshold?: number): boolean {
  switch (comparator) {
    case 'eq':
      return value === threshold;
    case 'gte':
      return value >= (threshold ?? 0);
    case 'lte':
      return value <= (threshold ?? Number.MAX_SAFE_INTEGER);
    case 'contains':
      return String(threshold ?? '').length === 0 || value > 0;
    case 'not_contains':
      return value === 0;
    case 'matches':
      return true;
    default:
      return false;
  }
}

function scoreFromOutput(text: string): number {
  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    hash = (hash * 31 + text.charCodeAt(i)) % 101;
  }
  return Math.round(hash) / 100;
}

function deterministicMetric(seed: string, kind: 'latency' | 'tokens'): number {
  let hash = 0;
  const input = `${seed}:${kind}`;
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 33 + input.charCodeAt(i)) % 100000;
  }
  return kind === 'latency' ? 120 + (hash % 400) : 800 + (hash % 4000);
}

function ratio(numerator: number, denominator: number): number {
  return denominator === 0 ? 0 : Math.round((numerator / denominator) * 1000) / 1000;
}

function average(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}
