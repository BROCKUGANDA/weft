import { describe, expect, it } from 'vitest';
import { detectConflict, issuesByPath, CONFLICT_MESSAGES } from '@/lib/sync/revision';

describe('conflict detection', () => {
  it('is clean when the server revision matches and there are no edits', () => {
    expect(detectConflict({ baseRevision: 4, serverRevision: 4, dirty: false })).toBe('clean');
  });

  it('is pending_sync when only local edits exist', () => {
    expect(detectConflict({ baseRevision: 4, serverRevision: 4, dirty: true })).toBe('pending_sync');
  });

  it('is stale when the server moved ahead but there are no local edits', () => {
    expect(detectConflict({ baseRevision: 4, serverRevision: 7, dirty: false })).toBe('stale');
  });

  it('is conflict when the server moved ahead AND local edits exist', () => {
    const state = detectConflict({ baseRevision: 4, serverRevision: 7, dirty: true });
    expect(state).toBe('conflict');
    // The message must tell the user both paths (reload or deliberate overwrite).
    expect(CONFLICT_MESSAGES.conflict).toMatch(/reload/i);
    expect(CONFLICT_MESSAGES.conflict).toMatch(/overwrite/i);
  });

  it('never reports a conflict from an unknown base revision', () => {
    expect(detectConflict({ baseRevision: undefined, serverRevision: 7, dirty: true })).toBe('pending_sync');
  });
});

describe('zod issue flattening', () => {
  it('maps dotted paths to the first message per field', () => {
    const map = issuesByPath([
      { path: ['model', 'provider'], message: 'Provider too short' },
      { path: ['model', 'provider'], message: 'Second message ignored' },
      { path: ['name'], message: 'Name required' },
    ]);
    expect(map).toEqual({
      'model.provider': 'Provider too short',
      name: 'Name required',
    });
  });
});
