/** Deterministic ULID-shaped suffixes and timestamps for e2e fixtures. */

// Crockford base32 without I, L, O, U — mirrors packages/shared-types ids.ts.
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

export const NOW = Date.UTC(2026, 0, 15, 12, 0, 0);

export function DEMO_ULID(n: number): string {
  let v = Math.max(1, Math.floor(n));
  let out = '';
  while (out.length < 26) {
    out = ALPHABET[v % 32] + out;
    v = Math.floor(v / 32) + 7;
  }
  return out;
}

export function iso(minutesAgo: number): string {
  return new Date(NOW - minutesAgo * 60_000).toISOString();
}
