/**
 * Activity barrel — the Temporal worker registers every activity produced by
 * these factories; the in-memory runner uses the same factories with
 * in-process doubles, which is what guarantees semantic parity.
 */

export * from './common.ts';
export * from './invoke-agent.ts';
export * from './invoke-tool.ts';
export * from './verify-output.ts';
export * from './wait-for-approval.ts';
export * from './persist-payload.ts';
export * from './record-event.ts';
export * from './policy-snapshot.ts';
