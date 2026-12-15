/**
 * "Wait for approval" activity — long-polls the approval store until the human
 * decision (through the core API) settles the request, the request expires, or
 * the caller's signal aborts. The Temporal workflow usually waits on its own
 * approval signal instead; this activity is the fallback for deployments that
 * prefer store-driven waiting.
 */

import type { ApprovalStoreLike, ApprovalWaitOutcome } from './common.js';

export function createWaitForApprovalActivity(deps: {
  approvalStore: ApprovalStoreLike;
  pollIntervalMs?: number;
}) {
  const pollIntervalMs = deps.pollIntervalMs ?? 2000;
  return async (request: {
    approvalId: string;
    expiryMs: number;
    signal?: AbortSignal;
  }): Promise<ApprovalWaitOutcome> => {
    const deadline = request.expiryMs > 0 ? Date.now() + request.expiryMs : Number.POSITIVE_INFINITY;
    for (;;) {
      if (request.signal?.aborted) return { decision: 'expired', approvals: [] };
      const record = await deps.approvalStore.get(request.approvalId);
      if (record && record.state !== 'pending' && record.state !== 'cancelled') {
        if (record.state === 'approved') return { decision: 'approved', approvals: record.approvals };
        if (record.state === 'rejected') return { decision: 'rejected', approvals: record.approvals };
        return { decision: 'expired', approvals: record.approvals };
      }
      if (Date.now() >= deadline) return { decision: 'expired', approvals: record?.approvals ?? [] };
      await new Promise<void>((resolve) => setTimeout(resolve, pollIntervalMs));
    }
  };
}
