#!/usr/bin/env node
/**
 * Contract drift check: regenerate OpenAPI in a temporary copy of the
 * api-contracts package and compare it with the committed openapi.json.
 *
 * Running the generator in a temp directory means this check never modifies
 * anything under packages/. A difference is a hard failure.
 */
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolveRoot();
const PKG = join(ROOT, 'packages', 'api-contracts');
const GENERATOR = join(PKG, 'scripts', 'generate-openapi.mjs');
const COMMITTED = join(PKG, 'openapi.json');

function resolveRoot() {
  const here = dirname(fileURLToPath(import.meta.url));
  return join(here, '..');
}

function firstDifference(a, b) {
  const linesA = a.split('\n');
  const linesB = b.split('\n');
  for (let i = 0; i < Math.max(linesA.length, linesB.length); i++) {
    if (linesA[i] !== linesB[i]) return `line ${i + 1}`;
  }
  return 'unknown';
}

let temp;
try {
  const committed = await readFile(COMMITTED, 'utf8');
  temp = await mkdtemp(join(tmpdir(), 'weft-openapi-check-'));
  // The real package declares "type": "module"; mirror that in the temp copy.
  await writeFile(join(temp, 'package.json'), '{"type":"module"}\n', 'utf8');
  await mkdir(join(temp, 'scripts'), { recursive: true });
  await mkdir(join(temp, 'src'), { recursive: true });
  await cp(GENERATOR, join(temp, 'scripts', 'generate-openapi.mjs'));
  await cp(join(PKG, 'src', 'index.ts'), join(temp, 'src', 'index.ts'));

  const result = spawnSync(process.execPath, [join(temp, 'scripts', 'generate-openapi.mjs')], {
    cwd: temp,
    encoding: 'utf8',
    env: (() => {
      const existing = process.env.NODE_OPTIONS ?? '';
      return {
        ...process.env,
        NODE_OPTIONS: existing.includes('--experimental-strip-types')
          ? existing
          : `${existing} --experimental-strip-types`.trim(),
      };
    })(),
  });
  if (result.status !== 0) {
    console.error(`FAIL  openapi generator exited ${result.status}`);
    console.error(result.stderr.trim());
    process.exit(1);
  }

  const regenerated = await readFile(join(temp, 'openapi.json'), 'utf8');
  if (regenerated !== committed) {
    console.error(`FAIL  OpenAPI drift at ${firstDifference(committed, regenerated)}`);
    console.error(`      regenerate with: node packages/api-contracts/scripts/generate-openapi.mjs`);
    console.error(`      (checked copy: ${relative(ROOT, temp)})`);
    process.exit(1);
  }
  console.log('PASS  openapi.json matches the authoritative endpoint table');
} catch (error) {
  console.error(`FAIL  contract check could not run: ${error.message}`);
  process.exit(1);
} finally {
  if (temp) await rm(temp, { recursive: true, force: true });
}
