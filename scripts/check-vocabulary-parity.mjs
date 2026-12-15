#!/usr/bin/env node
/**
 * Vocabulary parity check: the Python agent runtime mirrors the canonical
 * TypeScript vocabulary (`@weft/shared-types`) by hand, so drift is a real
 * defect class. This script extracts the TS `ID_PREFIXES`, `ERROR_CODES`,
 * `HTTP_STATUS_BY_CODE`, `AGENT_VISUAL_STATES`, and `CONNECTIVITY_STATES`
 * from ids.ts and their Python mirrors from ids.py / vocabulary.py /
 * errors.py, and fails (exit 1, drift lines listed) on any difference.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

function read(rel) {
  return readFileSync(join(ROOT, rel), 'utf8');
}

function block(source, pattern, label) {
  const match = pattern.exec(source);
  if (!match) throw new Error(`could not extract ${label}`);
  return match[1];
}

function tsIdPrefixes(source) {
  const body = block(source, /ID_PREFIXES = \{([^}]+)\} as const;/, 'TS ID_PREFIXES');
  return Object.fromEntries(
    [...body.matchAll(/(\w+): '([a-z]+)'/g)].map((m) => [m[1], m[2]]),
  );
}

function pyIdPrefixes(source) {
  const body = block(source, /ID_PREFIXES(?::[^=]+)?= \{([^}]+)\}/, 'Python ID_PREFIXES');
  return Object.fromEntries(
    [...body.matchAll(/"(\w+)": "([a-z]+)"/g)].map((m) => [m[1], m[2]]),
  );
}

function tsErrorCodes(source) {
  const body = block(source, /ERROR_CODES = \[([\s\S]*?)\] as const;/, 'TS ERROR_CODES');
  return [...body.matchAll(/'(WEFT-[A-Z]+-\d+)'/g)].map((m) => m[1]);
}

function tsHttpMap(source) {
  const body = block(source, /HTTP_STATUS_BY_CODE[^=]*= \{([^}]+)\};/, 'TS HTTP_STATUS_BY_CODE');
  return Object.fromEntries(
    [...body.matchAll(/'(WEFT-[A-Z]+-\d+)': (\d+)/g)].map((m) => [m[1], Number(m[2])]),
  );
}

function pyHttpMap(source) {
  const body = block(source, /HTTP_STATUS_BY_CODE(?::[^=]+)?= \{([^}]+)\}/, 'Python HTTP_STATUS_BY_CODE');
  return Object.fromEntries(
    [...body.matchAll(/"(WEFT-[A-Z]+-\d+)": (\d+)/g)].map((m) => [m[1], Number(m[2])]),
  );
}

function tsList(source, name) {
  const body = block(source, new RegExp(`${name} = \\[([\\s\\S]*?)\\] as const;`), `TS ${name}`);
  return [...body.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
}

function pyList(source, name) {
  const body = block(source, new RegExp(`${name}(?::[^=]+)?= \\(([^)]+)\\)`), `Python ${name}`);
  return [...body.matchAll(/"([a-z_]+)"/g)].map((m) => m[1]);
}

function diffMap(label, ts, py, drift) {
  for (const [key, value] of Object.entries(ts)) {
    if (!(key in py)) drift.push(`${label}: ${key} missing in Python`);
    else if (py[key] !== value) drift.push(`${label}: ${key} TS=${value} Python=${py[key]}`);
  }
  for (const key of Object.keys(py)) {
    if (!(key in ts)) drift.push(`${label}: ${key} present in Python but not TS`);
  }
}

function diffList(label, ts, py, drift) {
  if (JSON.stringify(ts) !== JSON.stringify(py)) {
    drift.push(`${label}: TS=[${ts.join(', ')}] Python=[${py.join(', ')}]`);
  }
}

const drift = [];
const idsTs = read('packages/shared-types/src/ids.ts');
const idsPy = read('services/agent-runtime/src/agent_runtime/ids.py');
const vocabularyPy = read('services/agent-runtime/src/agent_runtime/vocabulary.py');
const errorsPy = read('services/agent-runtime/src/agent_runtime/errors.py');

diffMap('ID_PREFIXES', tsIdPrefixes(idsTs), pyIdPrefixes(idsPy), drift);

const tsCodes = tsErrorCodes(idsTs);
const pyCodes = Object.keys(pyHttpMap(errorsPy));
for (const code of tsCodes) {
  if (!pyCodes.includes(code)) drift.push(`ERROR_CODES: ${code} missing in Python HTTP_STATUS_BY_CODE`);
}
for (const code of pyCodes) {
  if (!tsCodes.includes(code)) drift.push(`ERROR_CODES: ${code} in Python but not TS ERROR_CODES`);
}

diffMap('HTTP_STATUS_BY_CODE', tsHttpMap(idsTs), pyHttpMap(errorsPy), drift);
diffList('AGENT_VISUAL_STATES', tsList(idsTs, 'AGENT_VISUAL_STATES'), pyList(vocabularyPy, 'AGENT_VISUAL_STATES'), drift);
diffList('CONNECTIVITY_STATES', tsList(idsTs, 'CONNECTIVITY_STATES'), pyList(vocabularyPy, 'CONNECTIVITY_STATES'), drift);

if (drift.length) {
  console.error('FAIL  vocabulary parity drift detected (TS canonical vs Python mirror)');
  for (const line of drift) console.error(`      ${line}`);
  process.exit(1);
}
console.log(
  `PASS  vocabulary parity: ${Object.keys(tsIdPrefixes(idsTs)).length} id prefixes, ` +
    `${tsCodes.length} error codes, ${Object.keys(tsHttpMap(idsTs)).length} HTTP mappings, ` +
    `visual/connectivity enums match between TS and Python`,
);
