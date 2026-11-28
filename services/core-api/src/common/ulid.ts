/**
 * Monotonic ULID generator (Crockford base-32, 26 characters).
 * Satisfies the ULID shape required by `makeId` in `@weft/shared-types`.
 */
const ENCODING = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const RANDOM_LENGTH = 16;

import { createHash } from 'node:crypto';

let lastTime = -1;
let lastRandom: number[] = [];

function encodeTime(time: number): string {
  let out = '';
  for (let i = 9; i >= 0; i--) {
    const mod = time % 32;
    out = ENCODING[mod]! + out;
    time = (time - mod) / 32;
  }
  return out;
}

function encodeRandom(): string {
  let out = '';
  for (let i = 0; i < RANDOM_LENGTH; i++) {
    out += ENCODING[Math.floor(Math.random() * 32)]!;
  }
  return out;
}

/** Generates a ULID; monotonic within the same millisecond. */
export function ulid(now: number = Date.now()): string {
  if (now === lastTime) {
    // Bump the least significant random character for monotonicity.
    let i = lastRandom.length - 1;
    while (i >= 0 && lastRandom[i] === 31) {
      lastRandom[i] = 0;
      i--;
    }
    if (i < 0) {
      lastTime++;
      lastRandom = Array.from({ length: RANDOM_LENGTH }, () => 0);
    } else {
      lastRandom[i]!++;
    }
    return encodeTime(lastTime) + lastRandom.map((n) => ENCODING[n]!).join('');
  }
  lastTime = now;
  lastRandom = Array.from({ length: RANDOM_LENGTH }, () => Math.floor(Math.random() * 32));
  return encodeTime(now) + lastRandom.map((n) => ENCODING[n]!).join('');
}

const CROCKFORD = ENCODING;

/**
 * Deterministic ULID-shaped suffix derived from a namespace + key, used for
 * idempotent seeding of built-in records (templates, the default policy).
 */
export function deterministicUlidSuffix(namespace: string, key: string): string {
  const bytes = createHash('sha256').update(`${namespace}:${key}`).digest();
  let out = '';
  for (let i = 0; i < 26; i++) {
    out += CROCKFORD[bytes[i % bytes.length]! % 32]!;
  }
  return out;
}
