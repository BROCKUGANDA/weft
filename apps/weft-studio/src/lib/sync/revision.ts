/**
 * Revision tracking + conflict detection (pure logic, unit tested).
 *
 * Implements the shared `Revisioned` optimistic-concurrency envelope:
 *  - `clean`      local edits match the server revision
 *  - `pending_sync` there are unsaved local edits
 *  - `stale`      the server moved ahead while the editor was open
 *  - `conflict`   unsaved local edits AND the server moved ahead — never
 *                 silently overwrite (repo rule 8)
 */

export type ConflictState = 'clean' | 'pending_sync' | 'stale' | 'conflict';

export interface RevisionInput {
  /** Revision the client's edits are based on. */
  baseRevision: number | undefined;
  /** Latest revision observed from the server. */
  serverRevision: number | undefined;
  dirty: boolean;
}

export function detectConflict({ baseRevision, serverRevision, dirty }: RevisionInput): ConflictState {
  const serverAhead =
    serverRevision !== undefined && baseRevision !== undefined && serverRevision > baseRevision;
  if (dirty && serverAhead) return 'conflict';
  if (serverAhead) return 'stale';
  if (dirty) return 'pending_sync';
  return 'clean';
}

export const CONFLICT_MESSAGES: Record<ConflictState, string> = {
  clean: 'Up to date.',
  pending_sync: 'You have unsaved changes.',
  stale: 'A newer version was saved on the server. Reload to see it.',
  conflict:
    'A newer version was saved on the server while you have unsaved edits. Reload to discard your edits, or save to overwrite the server version deliberately.',
};

export interface FieldIssue {
  path: string;
  message: string;
}

/** Flattens a zod error into `field.path -> message` pairs for form rendering. */
export function issuesByPath(issues: Array<{ path: (string | number)[]; message: string }>): Record<string, string> {
  const map: Record<string, string> = {};
  for (const issue of issues) {
    const key = issue.path.join('.');
    if (!map[key]) map[key] = issue.message;
  }
  return map;
}
