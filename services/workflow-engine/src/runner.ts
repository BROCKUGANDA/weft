/**
 * The `WorkflowRunner` abstraction.
 *
 * Durable orchestration state lives in Temporal; the in-memory runner exists
 * for local development and tests and follows exactly the same step semantics
 * because both drive the same `GraphExecutor`. Both runners emit the same
 * `@weft/event-protocol` envelopes.
 */

import type { WorkflowRunner } from './types.js';

export type { ControlAction, RunHandle, RunResult, RunStateSnapshot, StartRunRequest } from './types.js';

export const RUNNER_SEMANTICS = Object.freeze([
  'resolve published workflow version',
  'resolve agents and tools through activities',
  'policy guard before every consequential step',
  'budget ledger with warning and hard stop',
  'frontier execution: sequential, condition branches, parallel + join',
  'verification gate with fail / route / approve outcomes',
  'approval gate pauses the run until a human decision arrives',
  'retry with backoff for retryable failures',
  'exception handler routing (retry / fallback / abort / notify)',
  'named checkpoints after every completed node',
  'branching always creates a NEW run id',
  'payload persistence and trace/telemetry events at finalization',
] as const);
