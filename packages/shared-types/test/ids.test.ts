import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import {
  ID_PREFIXES,
  fingerprintOperation,
  idKind,
  isWeftId,
  makeId,
} from '../src/ids.ts';

const ULID26 = '01J00000000000000000000000';

test('makeId round-trips every prefix kind through isWeftId/idKind', () => {
  for (const [kind, prefix] of Object.entries(ID_PREFIXES)) {
    const id = makeId(kind as keyof typeof ID_PREFIXES, ULID26);
    assert.equal(isWeftId(id), true, `${kind} id should validate: ${id}`);
    assert.equal(idKind(id), prefix, `${kind} prefix should round-trip`);
    assert.ok(id.startsWith(`${prefix}_`), `${kind} id must start with its prefix`);
  }
});

test('membership and memoryRecord prefixes are distinct', () => {
  assert.equal(ID_PREFIXES.membership, 'mbr');
  assert.equal(ID_PREFIXES.memoryRecord, 'mem');
  assert.notEqual(makeId('membership', ULID26), makeId('memoryRecord', ULID26));
});

test('makeId rejects a malformed suffix', () => {
  assert.throws(() => makeId('agent', 'not-a-ulid'));
});

test('fingerprintOperation is deterministic and order-sensitive', () => {
  assert.equal(fingerprintOperation(['a', 'b']), fingerprintOperation(['a', 'b']));
  assert.notEqual(fingerprintOperation(['a', 'b']), fingerprintOperation(['b', 'a']));
  assert.notEqual(fingerprintOperation(['ab']), fingerprintOperation(['a', 'b']));
});

test('fingerprintOperation matches node:crypto sha256 of parts.join(newline)', () => {
  const cases: string[][] = [[], [''], ['abc'], ['a', 'b', 'c'], ['ünïcode', '操作']];
  for (const parts of cases) {
    const expected = createHash('sha256').update(parts.join('\n')).digest('hex');
    assert.equal(fingerprintOperation(parts), expected);
  }
  assert.equal(
    fingerprintOperation([]),
    'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
  );
});
