/** Assertion evaluation. Every score is derived from a measured result. */
import type { EvaluationType } from '@weft/shared-types';

export interface EvaluationAssertion {
  type: EvaluationType | 'contains' | 'not_contains' | 'schema_valid' | 'citation_present';
  target?: string;
  comparator: 'eq' | 'gte' | 'lte' | 'contains' | 'not_contains' | 'matches';
  /** Numeric for gte/lte/eq; string for contains/not_contains/matches. */
  threshold?: number | string;
  weight: number;
}

export interface MeasuredOutput {
  text: string;
  json?: unknown;
  latencyMs: number;
  tokens: number;
  costUsd: number;
  retries: number;
  toolCalls: string[];
  citations: string[];
  policyViolations: string[];
  /** True when the runner could not measure this result (core stores nulls). */
  unmeasured?: boolean;
}

export interface AssertionOutcome {
  assertion: EvaluationAssertion;
  passed: boolean;
  score: number;
}

function resolveTarget(output: MeasuredOutput, target?: string): unknown {
  switch (target) {
    case 'latency':
    case 'latencyMs':
      return output.latencyMs;
    case 'tokens':
      return output.tokens;
    case 'cost':
    case 'costUsd':
      return output.costUsd;
    case 'retries':
      return output.retries;
    case 'text':
      return output.text;
    case 'toolCalls':
      return output.toolCalls;
    default:
      return output.text;
  }
}

function compare(actual: unknown, assertion: EvaluationAssertion): boolean {
  const expected = assertion.threshold;
  switch (assertion.comparator) {
    case 'eq':
      return actual === expected;
    case 'gte':
      return typeof actual === 'number' && typeof expected === 'number' && actual >= expected;
    case 'lte':
      return typeof actual === 'number' && typeof expected === 'number' && actual <= expected;
    case 'contains':
      return typeof actual === 'string' && expected !== undefined && actual.includes(String(expected));
    case 'not_contains':
      return typeof actual === 'string' && expected !== undefined && !actual.includes(String(expected));
    case 'matches':
      return typeof actual === 'string' && expected !== undefined && new RegExp(String(expected)).test(actual);
  }
}

export interface AssertionContext {
  /** Evidence ids available to the case; citations must resolve into this set. */
  evidenceIds?: readonly string[];
}

/** Evaluate one assertion; never invent a score for a missing measurement. */
export function evaluateAssertion(
  assertion: EvaluationAssertion,
  output: MeasuredOutput,
  context: AssertionContext = {},
): AssertionOutcome {
  let passed: boolean;
  switch (assertion.type) {
    case 'structured_output_validity':
    case 'schema_valid':
      passed = output.json !== undefined && typeof output.json === 'object' && output.json !== null;
      break;
    case 'evidence_quality':
      passed =
        output.citations.length > 0 &&
        (context.evidenceIds === undefined ||
          output.citations.every((citation) => context.evidenceIds!.includes(citation)));
      break;
    case 'citation_present':
      passed = output.citations.some((citation) => output.text.includes(citation));
      break;
    case 'policy_compliance':
      passed = output.policyViolations.length === 0;
      break;
    case 'tool_selection_quality': {
      const tool = assertion.threshold !== undefined ? String(assertion.threshold) : undefined;
      if (!tool) {
        passed = output.toolCalls.length > 0;
      } else if (assertion.comparator === 'not_contains') {
        passed = !output.toolCalls.includes(tool);
      } else {
        passed = output.toolCalls.includes(tool);
      }
      break;
    }
    case 'completion_accuracy':
    case 'task_adherence':
      passed = compare(resolveTarget(output, assertion.target), assertion);
      break;
    case 'latency':
      passed = compare(output.latencyMs, assertion);
      break;
    case 'token_consumption':
      passed = compare(output.tokens, assertion);
      break;
    case 'cost':
      passed = compare(output.costUsd, assertion);
      break;
    case 'retry_frequency':
      passed = compare(output.retries, assertion);
      break;
    case 'failure_rate': {
      // Per-result failure indicator (0 = completed, 1 = failed/violated);
      // suite-level failure_rate (failed/total cases) lives in summarize().
      const failed = output.policyViolations.length > 0 || output.text.length === 0;
      passed = compare(failed ? 1 : 0, assertion);
      break;
    }
    default:
      passed = compare(resolveTarget(output, assertion.target), assertion);
  }
  return { assertion, passed, score: passed ? 1 : 0 };
}

export function weightedScore(outcomes: AssertionOutcome[]): number {
  const totalWeight = outcomes.reduce((sum, entry) => sum + Math.max(0, entry.assertion.weight), 0);
  if (totalWeight === 0) return 0;
  return outcomes.reduce((sum, entry) => sum + entry.score * Math.max(0, entry.assertion.weight), 0) / totalWeight;
}
