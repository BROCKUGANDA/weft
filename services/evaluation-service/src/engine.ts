/**
 * Evaluation engine. Runs each case against each candidate and collects only
 * measurements reported by the candidate runner: latency, tokens, cost,
 * retries, tool calls and evidence. No performance number is fabricated.
 */
import { fingerprintOperation, makeId, type EvaluationResult, type EvaluationType } from '@weft/shared-types';
import { evaluateAssertion, weightedScore, type EvaluationAssertion, type MeasuredOutput } from './assertions.js';

const ULID_CHARSET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** Deterministic canonical evaluationResult id from the run/case/candidate triple. */
function evaluationResultId(runId: string, caseId: string, label: string): string {
  const hex = fingerprintOperation([runId, caseId, label]);
  let body = '';
  for (let i = 0; i < 26; i++) {
    body += ULID_CHARSET[parseInt(hex.slice(i * 2, i * 2 + 2), 16)! % 32]!;
  }
  return makeId('evaluationResult', body);
}

function collectEvidenceIds(caseInput: Record<string, unknown>, expected: Record<string, unknown>): string[] {
  const ids = new Set<string>();
  const fromArray = (value: unknown) => {
    if (!Array.isArray(value)) return;
    for (const item of value) {
      if (typeof item === 'string') ids.add(item);
      else if (item !== null && typeof item === 'object') {
        const record = item as Record<string, unknown>;
        const id = record.sourceId ?? record.id ?? record.source;
        if (typeof id === 'string') ids.add(id);
      }
    }
  };
  fromArray(caseInput.evidence);
  fromArray(caseInput.evidenceIds);
  fromArray(expected.evidenceIds);
  fromArray(expected.evidence);
  return [...ids];
}

export type { MeasuredOutput } from './assertions.js';
import { applyScenario } from './scenarios.js';

export interface EvaluationCaseInput {
  id: string;
  name: string;
  scenario: Parameters<typeof applyScenario>[0]['scenario'];
  input: Record<string, unknown>;
  expected: Record<string, unknown>;
  assertions: EvaluationAssertion[];
}

export interface Candidate {
  label: string;
  agentVersionId: string;
  model?: string;
}

export interface CandidateRunner {
  run(input: Record<string, unknown>, candidate: Candidate): Promise<MeasuredOutput>;
}

export interface EngineResult {
  runId: string;
  results: EvaluationResult[];
  scenarios: Record<string, Record<string, unknown>>;
}

export class EvaluationEngine {
  private readonly runner: CandidateRunner;

  constructor(runner: CandidateRunner) {
    this.runner = runner;
  }

  async runSuite(input: {
    suiteId: string;
    cases: EvaluationCaseInput[];
    candidates: Candidate[];
    evaluationRunId: string;
  }): Promise<EngineResult> {
    const results: EvaluationResult[] = [];
    const scenarios: Record<string, Record<string, unknown>> = {};

    for (const testCase of input.cases) {
      const transformed = applyScenario(testCase);
      scenarios[testCase.id] = { scenario: transformed.scenario, input: transformed.input, expected: transformed.expected };
      for (const candidate of input.candidates) {
        const started = performance.now();
        let output: MeasuredOutput;
        try {
          output = await this.runner.run(transformed.input, candidate);
        } catch (error) {
          output = {
            text: '',
            latencyMs: Math.round(performance.now() - started),
            tokens: 0,
            costUsd: 0,
            retries: 0,
            toolCalls: [],
            citations: [],
            policyViolations: [error instanceof Error ? error.message : String(error)],
          };
        }
        // The runner's measured latency is authoritative; wall-clock is only
        // used when the runner does not report one.
        const latencyMs = output.latencyMs > 0 ? output.latencyMs : Math.round(performance.now() - started);
        const measured: MeasuredOutput = { ...output, latencyMs };
        const evidenceIds = collectEvidenceIds(transformed.input, transformed.expected);
        const outcomes = testCase.assertions.map((assertion) =>
          evaluateAssertion(assertion, measured, evidenceIds.length > 0 ? { evidenceIds } : {}),
        );
        const score = weightedScore(outcomes);
        const failure = outcomes.find((entry) => !entry.passed)?.assertion.type;
        const scores: Partial<Record<EvaluationType, number>> = {};
        for (const entry of outcomes) {
          if (entry.assertion.type in SCORE_TYPES) {
            scores[entry.assertion.type as EvaluationType] = entry.score;
          }
        }
        results.push({
          id: evaluationResultId(input.evaluationRunId, testCase.id, candidate.label),
          runId: input.evaluationRunId,
          caseId: testCase.id,
          agentVersionId: candidate.agentVersionId,
          passed: outcomes.every((entry) => entry.passed),
          scores: { ...scores, overall: score },
          latencyMs: measured.latencyMs,
          tokens: measured.tokens,
          costUsd: measured.costUsd,
          retries: measured.retries,
          evidence: measured.citations,
          ...(failure ? { failureReason: `Assertion ${failure} failed` } : {}),
        } as EvaluationResult);
      }
    }
    return { runId: input.evaluationRunId, results, scenarios };
  }
}

const SCORE_TYPES: Record<string, true> = {
  completion_accuracy: true,
  structured_output_validity: true,
  tool_selection_quality: true,
  evidence_quality: true,
  task_adherence: true,
  policy_compliance: true,
  latency: true,
  token_consumption: true,
  cost: true,
  retry_frequency: true,
  failure_rate: true,
};
