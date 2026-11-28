/**
 * Pure decision helpers for the unsaved-change guard (unit tested here; the
 * React wiring lives in unsaved-changes.tsx).
 */

export type DirtyState = 'clean' | 'dirty' | 'conflict';
export type Decision = 'leave' | 'stay';

/** Dirty or conflicted editors must be intercepted before in-shell navigation. */
export function shouldInterceptNavigation(state: DirtyState): boolean {
  return state !== 'clean';
}

/** A deliberate decision (leave) resets the guard; staying keeps it. */
export function stateAfterDecision(state: DirtyState, decision: Decision): DirtyState {
  return decision === 'leave' ? 'clean' : state;
}
