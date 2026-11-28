/**
 * @weft/workflow-engine — durable workflow orchestration.
 *
 * Public surface: the runner abstraction (`WorkflowRunner` + Temporal and
 * in-memory implementations), the deterministic graph executor with its
 * scheduler, the policy guard, checkpoints and the event log.
 */

export { GraphExecutor } from './graph/executor.ts';
export type { ExecutorOptions } from './graph/executor.ts';
export {
  ApprovalExpiredError,
  ApprovalRejectedError,
  BudgetExceededError,
  NodeExecutionFailure,
  RunCancelledError,
} from './graph/executor.ts';

export * from './graph/scheduler.ts';
export * from './graph/expression.ts';

export {
  RunEventLog,
  syntheticEventId,
} from './events/event-log.ts';
export type { EmitFields, EventSink, RunEventLogBase } from './events/event-log.ts';

export {
  PolicyGuard,
  PolicyViolationError,
  defaultPolicySnapshot,
  executionLevelRank,
  riskWithinCeiling,
} from './policy/policy-guard.ts';

export {
  InMemoryCheckpointStore,
  createPersistingCheckpointStore,
  planBranchFromCheckpoint,
} from './checkpoints/checkpoint-store.ts';

export { RUNNER_SEMANTICS } from './runner.ts';

export { InMemoryWorkflowRunner, PendingApprovalRegistry, withInMemoryApprovals } from './in-memory-runner.ts';
export type { InMemoryRunnerOptions } from './in-memory-runner.ts';

export {
  TemporalWorkflowRunner,
  APPROVAL_SIGNAL,
  CONTROL_SIGNAL,
  STATE_QUERY,
  WORKFLOW_NAME,
} from './temporal/runner.ts';
export type { TemporalRunnerOptions } from './temporal/runner.ts';

export * from './temporal/activities/index.ts';

export * from './types.ts';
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
} from './ids.ts';
