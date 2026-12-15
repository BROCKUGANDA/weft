/**
 * @weft/workflow-engine — durable workflow orchestration.
 *
 * Public surface: the runner abstraction (`WorkflowRunner` + Temporal and
 * in-memory implementations), the deterministic graph executor with its
 * scheduler, the policy guard, checkpoints and the event log.
 */

export { GraphExecutor } from './graph/executor.js';
export type { ExecutorOptions } from './graph/executor.js';
export {
  ApprovalExpiredError,
  ApprovalRejectedError,
  BudgetExceededError,
  NodeExecutionFailure,
  RunCancelledError,
} from './graph/executor.js';

export * from './graph/scheduler.js';
export * from './graph/expression.js';

export {
  RunEventLog,
  syntheticEventId,
} from './events/event-log.js';
export type { EmitFields, EventSink, RunEventLogBase } from './events/event-log.js';

export {
  PolicyGuard,
  PolicyViolationError,
  defaultPolicySnapshot,
  executionLevelRank,
  riskWithinCeiling,
} from './policy/policy-guard.js';

export {
  InMemoryCheckpointStore,
  createPersistingCheckpointStore,
  planBranchFromCheckpoint,
} from './checkpoints/checkpoint-store.js';

export { RUNNER_SEMANTICS } from './runner.js';

export { InMemoryWorkflowRunner, PendingApprovalRegistry, withInMemoryApprovals } from './in-memory-runner.js';
export type { InMemoryRunnerOptions } from './in-memory-runner.js';

export {
  TemporalWorkflowRunner,
  APPROVAL_SIGNAL,
  CONTROL_SIGNAL,
  STATE_QUERY,
  WORKFLOW_NAME,
} from './temporal/runner.js';
export type { TemporalRunnerOptions } from './temporal/runner.js';

export * from './temporal/activities/index.js';

export * from './types.js';
export {
  deterministicIdFactory,
  deterministicUlid,
  newCorrelationId,
  newEventId,
  newOrganizationId,
  newWorkflowRunId,
  randomIdFactory,
  stableHash,
  ulid,
} from './ids.js';
