/**
 * Policy snapshot activity — resolves the organization's active policy once at
 * workflow start. The result is replayed from workflow history, so the policy
 * evaluation inside the workflow stays deterministic.
 */

import type { PolicySnapshot } from '../../types.ts';

export function createPolicySnapshotActivity(deps: {
  loadPolicy: (organizationId: string) => Promise<PolicySnapshot>;
}) {
  return async (organizationId: string): Promise<PolicySnapshot> => {
    return deps.loadPolicy(organizationId);
  };
}
