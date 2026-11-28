import { makeId, ID_PREFIXES, type Branded, type CorrelationId } from '@weft/shared-types';
import type { ulid as ulidFn } from './ulid';

type UlidFn = typeof ulidFn;
type IdKind = keyof typeof ID_PREFIXES;

/** Generates a fresh canonical WEFT identifier of the given kind. */
export function newId<K extends IdKind>(kind: K, ulidFnRef: UlidFn): Branded<K, (typeof ID_PREFIXES)[K]> {
  return makeId(kind, ulidFnRef());
}

/** Generates a canonical correlation id (`req_01J8...`). */
export function newCorrelationId(ulidFnRef: UlidFn): CorrelationId {
  return makeId('request', ulidFnRef()) as CorrelationId;
}

const ULID_PATTERN = /^[0-9A-HJKMNP-TV-Z]{26}$/;

/** True when a suffix is a well-formed ULID. */
export function isUlid(value: string): boolean {
  return ULID_PATTERN.test(value);
}
