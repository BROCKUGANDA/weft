export { EvaluationEngine } from './engine.js';
export type { EvaluationCaseInput, Candidate, CandidateRunner, EngineResult } from './engine.js';
export { evaluateAssertion, weightedScore } from './assertions.js';
export type { EvaluationAssertion, MeasuredOutput, AssertionOutcome } from './assertions.js';
export { applyScenario, ALL_SCENARIOS } from './scenarios.js';
export { summarize, compare, exportComparison } from './comparison.js';
export type { CandidateSummary, ComparisonRow } from './comparison.js';
