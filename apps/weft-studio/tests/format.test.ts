import { describe, expect, it } from 'vitest';

describe('formatting helpers', () => {
  it('formats USD with small-amount precision', async () => {
    const { formatUsd } = await import('@/lib/format');
    expect(formatUsd(0.4213)).toBe('$0.4213');
    expect(formatUsd(12)).toBe('$12.00');
    expect(formatUsd(4200, { compact: true })).toBe('$4.2k');
    expect(formatUsd(Number.NaN)).toBe('—');
  });

  it('formats token counts with k/M suffixes', async () => {
    const { formatTokens } = await import('@/lib/format');
    expect(formatTokens(950)).toBe('950');
    expect(formatTokens(15_500)).toBe('15.5k');
    expect(formatTokens(41_240_500)).toBe('41.2M');
  });

  it('shortens identifiers without hiding their kind', async () => {
    const { formatId } = await import('@/lib/format');
    expect(formatId('agt_01HF27AK5WM8Q2VTZ9BX4RJN3P')).toMatch(/^agt_….{4}$/);
    expect(formatId('agt_short')).toBe('agt_short');
    expect(formatId(undefined)).toBe('—');
  });

  it('humanizes durations at sane scales', async () => {
    const { formatDurationMs } = await import('@/lib/format');
    expect(formatDurationMs(420)).toBe('420 ms');
    expect(formatDurationMs(4_200)).toBe('4.20 s');
    expect(formatDurationMs(75_000)).toBe('1m 15s');
    expect(formatDurationMs(undefined)).toBe('—');
  });
});
