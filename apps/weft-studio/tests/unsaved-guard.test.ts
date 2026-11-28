import { describe, expect, it } from 'vitest';

describe('unsaved-change guard logic', () => {
  it('clean editors navigate immediately; dirty editors are intercepted', async () => {
    const mod = await import('@/lib/sync/unsaved-guard-logic');
    expect(mod.shouldInterceptNavigation('clean')).toBe(false);
    expect(mod.shouldInterceptNavigation('dirty')).toBe(true);
    expect(mod.shouldInterceptNavigation('conflict')).toBe(true);
  });

  it('confirming navigation resets the dirty flag', async () => {
    const mod = await import('@/lib/sync/unsaved-guard-logic');
    const next = mod.stateAfterDecision('dirty', 'leave');
    expect(next).toBe('clean');
    expect(mod.stateAfterDecision('dirty', 'stay')).toBe('dirty');
  });

  it('conflict state survives a stay decision and is resolved by leave', async () => {
    const mod = await import('@/lib/sync/unsaved-guard-logic');
    expect(mod.stateAfterDecision('conflict', 'stay')).toBe('conflict');
    expect(mod.stateAfterDecision('conflict', 'leave')).toBe('clean');
  });
});
