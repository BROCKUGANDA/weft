/**
 * Activity barrel — the Temporal worker registers every activity produced by
 * these factories; the in-memory runner uses the same factories with
 * in-process doubles, which is what guarantees semantic parity.
 */

export * from './common.js';
export * from './invoke-agent.js';
export * from './invoke-tool.js';
export * from './verify-output.js';
export * from './wait-for-approval.js';
export * from './persist-payload.js';
export * from './record-event.js';
export * from './policy-snapshot.js';
