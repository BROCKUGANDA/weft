#!/usr/bin/env node
/**
 * Validate docs/testing/edge-case-matrix.json: at least 210 cases, every id
 * present and unique. With --strict a missing file is a failure (CI mode);
 * without --strict a missing file is a clear SKIP for local verification while
 * other workstreams are still writing the document.
 */
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FILE = join(ROOT, 'docs', 'testing', 'edge-case-matrix.json');
const MIN_CASES = 210;
const strict = process.argv.includes('--strict');

function fail(message) {
  console.error(`FAIL  ${message}`);
  process.exit(1);
}

let raw;
try {
  raw = await readFile(FILE, 'utf8');
} catch (error) {
  if (strict && error.code === 'ENOENT') fail(`missing ${relative()}`);
  console.log('SKIP  edge-case matrix not present yet (docs/testing/edge-case-matrix.json)');
  process.exit(0);
}

function relative() {
  return 'docs/testing/edge-case-matrix.json';
}

let data;
try {
  data = JSON.parse(raw);
} catch (error) {
  fail(`edge-case matrix is not valid JSON: ${error.message}`);
}

let cases;
if (Array.isArray(data)) cases = data;
else if (Array.isArray(data?.cases)) cases = data.cases;
else if (Array.isArray(data?.edgeCases)) cases = data.edgeCases;
else if (Array.isArray(data?.matrix)) cases = data.matrix;
else fail('expected an array, or an object with cases / edgeCases / matrix');

if (cases.length < MIN_CASES) fail(`only ${cases.length} cases (need >= ${MIN_CASES})`);

const seen = new Set();
const invalid = [];
for (const [index, item] of cases.entries()) {
  const id = typeof item === 'object' && item !== null ? item.id : undefined;
  if (typeof id !== 'string' || id.trim() === '') {
    invalid.push(`case ${index} has no id`);
    continue;
  }
  if (seen.has(id)) invalid.push(`duplicate id: ${id}`);
  seen.add(id);
}
if (invalid.length) fail(`${invalid.length} id problem(s): ${invalid.slice(0, 5).join('; ')}`);

console.log(`PASS  edge-case matrix: ${cases.length} cases, all ids unique`);
