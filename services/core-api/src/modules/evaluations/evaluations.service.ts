import { Injectable } from '@nestjs/common';
import type { z } from 'zod';
import type { EvaluationType, RunState } from '@weft/shared-types';
import { EVALUATION_TYPES } from '@weft/shared-types';
import { evaluationRunSchema, evaluationSuiteSchema } from '@weft/validation-schemas';
import { EvaluationEngine, type Candidate, type CandidateRunner, type MeasuredOutput } from '@weft/evaluation-service';
import { ulid } from '../../common/ulid';
import { WeftException } from '../../common/weft-error';
import { describeThrown } from '../../common/weft-error';
import type { PageRequest, PageResult } from '../../common/pagination';
import { AuditService } from '../audit/audit.service';
import { AgentsRepository } from '../agents/agents.repository';
import { AgentRuntimeHttpClient } from '../runs/agent-runtime.client';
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
    avgLatencyMs: number | null;
    avgCostUsd: number | null;
    avgTokens: number | null;
    perType: Partial<Record<EvaluationType, number>>;
  }>;
  winner?: { label: string; byPassRate: true };
  reason?: string;
}

const SCENARIO_MOCK_CODES: Record<string, string> = {
  tool_failure: 'WEFT-TOOL-003',
  provider_timeout: 'WEFT-MODEL-001',
  rate_limiting: 'WEFT-MODEL-002',
  malformed_tool_output: 'WEFT-TOOL-003',
};

/**
 * Evaluation harness: delegates to `@weft/evaluation-service` (the single
 * evaluator) with a CandidateRunner that executes each candidate agent
 * through the agent-runtime HTTP path (the same surface the workflow
 * invokeAgent activity uses). Only measured metrics are stored; a candidate
 * that cannot be executed is recorded `unmeasured` with null metrics, and
 * comparison declares no winner while any compared metric is unmeasured.
 */
@Injectable()
export class EvaluationsService {
  constructor(
    private readonly repository: EvaluationsRepository,
    private readonly workspaces: WorkspacesService,
    private readonly audit: AuditService,
    private readonly agents: AgentsRepository,
    private readonly agentRuntime: AgentRuntimeHttpClient,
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
      dryRun: false,
    };
    await this.repository.insertRun(run);

    // The single evaluator executes every case × candidate through the
    // CandidateRunner below (agent-runtime HTTP). Outcomes are recorded in
    // engine call order so unmeasured results can be aligned afterwards.
    const unmeasuredOutcomes: boolean[] = [];
    const candidateRunner: CandidateRunner = {
      run: async (caseInput, candidate) =>
        this.runCandidate(tenant, suite.workspaceId, runId, correlationId, caseInput, candidate, unmeasuredOutcomes),
    };
    let engineResults;
    try {
      const engine = new EvaluationEngine(candidateRunner);
      const outcome = await engine.runSuite({
        suiteId: suite.id,
        evaluationRunId: runId,
        cases: cases.map((evaluationCase) => ({
          id: evaluationCase.id,
          name: evaluationCase.name,
          scenario: evaluationCase.scenario,
          input: evaluationCase.input,
          expected: evaluationCase.expected ?? {},
          assertions: evaluationCase.assertions,
        })),
        candidates: input.candidates.map((candidate) => ({
          label: candidate.label,
          agentVersionId: candidate.agentVersionId,
          ...(candidate.model ? { model: candidate.model } : {}),
        })),
      });
      engineResults = outcome.results;
    } catch (error) {
      await this.repository.patchRun(runId, tenant.organizationId, {
        state: 'failed',
        endedAt: new Date().toISOString(),
        results: [],
        summary: {},
      }).catch(() => undefined);
      throw new WeftException({
        code: 'WEFT-EVAL-001',
        message: `Evaluation suite failed: ${describeThrown(error).message}`,
      });
    }

    const results: EvaluationResultRecord[] = [];
    for (const [index, engineResult] of engineResults.entries()) {
      const unmeasured = unmeasuredOutcomes[index] === true;
      const record: EvaluationResultRecord = {
        ...engineResult,
        organizationId: tenant.organizationId,
        ...(unmeasured
          ? { tokens: null, costUsd: null, latencyMs: null, unmeasured: true }
          : {}),
      } as EvaluationResultRecord;
      await this.repository.insertResult(record);
      results.push(record);
    }

    const summary: EvaluationRunRecord['summary'] = {};
    for (const candidate of input.candidates) {
      const candidateResults = results.filter((r) => r.agentVersionId === candidate.agentVersionId);
      summary[candidate.label] = {
        passRate: ratio(candidateResults.filter((r) => r.passed).length, candidateResults.length),
        avgLatencyMs: averageNullable(candidateResults.map((r) => r.latencyMs)),
        avgCostUsd: round4Nullable(averageNullable(candidateResults.map((r) => r.costUsd))),
      };
    }

    const completed: EvaluationRunRecord = {
      ...run,
      state: 'completed' as RunState,
      endedAt: new Date().toISOString(),
      results,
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
      metadata: { suiteId: suite.id, candidates: input.candidates.map((c) => c.label), dryRun: false },
    }, correlationId);
    return completed;
  }

  /**
   * Executes one candidate against one case through the agent-runtime HTTP
   * path and returns only measured values. Injected mock scenarios throw the
   * named canonical error (the engine records it as a failed result);
   * execution failures return an explicitly `unmeasured` output so core
   * stores null metrics instead of invented zeros.
   */
  private async runCandidate(
    tenant: { organizationId: string; userId: string },
    workspaceId: string,
    evaluationRunId: string,
    correlationId: string | undefined,
    caseInput: Record<string, unknown>,
    candidate: Candidate,
    unmeasuredOutcomes: boolean[],
  ): Promise<MeasuredOutput> {
    const scenarioMock = typeof caseInput.scenarioMock === 'string' ? caseInput.scenarioMock : undefined;
    if (scenarioMock && SCENARIO_MOCK_CODES[scenarioMock]) {
      unmeasuredOutcomes.push(false);
      throw new Error(`${SCENARIO_MOCK_CODES[scenarioMock]}: scenario ${scenarioMock} injected`);
    }
    const version =
      (await this.agents.findVersion(candidate.agentVersionId, tenant.organizationId)) ??
      (await this.agents.findAnyVersion(candidate.agentVersionId));
    if (!version) {
      unmeasuredOutcomes.push(true);
      return {
        text: '',
        latencyMs: 0,
        tokens: 0,
        costUsd: 0,
        retries: 0,
        toolCalls: [],
        citations: [],
        policyViolations: [`WEFT-AGENT-002: agent version ${candidate.agentVersionId} not found`],
        unmeasured: true,
      };
    }
    const started = performance.now();
    try {
      const activity = await this.agentRuntime.runAgent({
        agentId: version.agentId,
        agentVersionId: candidate.agentVersionId,
        config: version.config,
        objective:
          typeof caseInput.objective === 'string' && caseInput.objective.length >= 12
            ? caseInput.objective
            : 'Complete the evaluation case objective',
        input: caseInput,
        context: {
          runId: evaluationRunId as never,
          organizationId: tenant.organizationId as never,
          workspaceId,
          workflowVersionId: '' as never,
          workflowDefinitionId: '' as never,
          correlationId: (correlationId ?? '') as never,
          mode: 'simulation',
          createdBy: tenant.userId,
          inputs: caseInput,
          budget: { maxCostUsd: 25, warnAtPercent: 80, maxTokens: 1_000_000 },
        },
        signal: AbortSignal.timeout(120_000),
      });
      unmeasuredOutcomes.push(false);
      const output = activity.output;
      const outputRecord =
        output !== null && typeof output === 'object' && !Array.isArray(output)
          ? (output as Record<string, unknown>)
          : undefined;
      return {
        text: typeof output === 'string' ? output : JSON.stringify(output ?? ''),
        json: outputRecord,
        latencyMs: Math.round(performance.now() - started),
        tokens: activity.tokens,
        costUsd: activity.costUsd,
        retries: 0,
        toolCalls: extractToolCalls(outputRecord),
        citations: extractCitations(outputRecord),
        policyViolations: [],
      };
    } catch (error) {
      unmeasuredOutcomes.push(true);
      return {
        text: '',
        latencyMs: 0,
        tokens: 0,
        costUsd: 0,
        retries: 0,
        toolCalls: [],
        citations: [],
        policyViolations: [describeThrown(error).message],
        unmeasured: true,
      };
    }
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
        avgLatencyMs: averageNullable(candidateResults.map((r) => r.latencyMs)),
        avgCostUsd: round4Nullable(averageNullable(candidateResults.map((r) => r.costUsd))),
        avgTokens: (() => {
          const avg = averageNullable(candidateResults.map((r) => r.tokens));
          return avg === null ? null : Math.round(avg);
        })(),
        perType,
      };
    });
    const hasUnmeasured = run.results.some((r) => r.unmeasured === true);
    if (hasUnmeasured) {
      return {
        evaluationRunId: run.id,
        dryRun: run.dryRun,
        candidates,
        reason: 'unmeasured metric',
      };
    }
    const sorted = [...candidates].sort((a, b) => b.passRate - a.passRate);
    const best = sorted[0];
    const tied = best !== undefined && sorted[1]?.passRate === best.passRate;
    return {
      evaluationRunId: run.id,
      dryRun: run.dryRun,
      candidates,
      ...(best && !tied ? { winner: { label: best.label, byPassRate: true as const } } : {}),
      ...(tied ? { reason: 'tie' } : {}),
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

function extractToolCalls(output: Record<string, unknown> | undefined): string[] {
  if (!output || !Array.isArray(output.toolRuns)) return [];
  const ids: string[] = [];
  for (const run of output.toolRuns as Array<Record<string, unknown>>) {
    const toolId = run.toolId;
    if (typeof toolId === 'string') ids.push(toolId);
  }
  return ids;
}

function extractCitations(output: Record<string, unknown> | undefined): string[] {
  if (!output) return [];
  const citations: string[] = [];
  for (const key of ['citations', 'evidence'] as const) {
    const value = output[key];
    if (!Array.isArray(value)) continue;
    for (const item of value) {
      if (typeof item === 'string') citations.push(item);
      else if (item !== null && typeof item === 'object') {
        const record = item as Record<string, unknown>;
        const id = record.sourceId ?? record.id ?? record.source;
        if (typeof id === 'string') citations.push(id);
      }
    }
  }
  return citations;
}

function ratio(numerator: number, denominator: number): number {
  return denominator === 0 ? 0 : Math.round((numerator / denominator) * 1000) / 1000;
}

function average(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

/** Average over measured (non-null) values; null when nothing was measured. */
function averageNullable(values: Array<number | null>): number | null {
  const measured = values.filter((value): value is number => typeof value === 'number');
  return measured.length === 0 ? null : average(measured);
}

function round4Nullable(value: number | null): number | null {
  return value === null ? null : Math.round(value * 10000) / 10000;
}
