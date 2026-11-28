export { EvaluationEngine } from './engine.ts';
export type { EvaluationCaseInput, Candidate, CandidateRunner, EngineResult } from './engine.ts';
export { evaluateAssertion, weightedScore } from './assertions.ts';
export type { EvaluationAssertion, MeasuredOutput, AssertionOutcome } from './assertions.ts';
export { applyScenario, ALL_SCENARIOS } from './scenarios.ts';
export { summarize, compare, exportComparison } from './comparison.ts';
export type { CandidateSummary, ComparisonRow } from './comparison.ts';
