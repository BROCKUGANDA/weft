#!/usr/bin/env node
/** Format the files owned by the DevOps workstream (no source tree changes). */
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const patterns = [
  'infrastructure/**/*.{md,json,yml,yaml,mjs}',
  '.github/**/*.{md,yml,yaml}',
  'scripts/*.mjs',
  'CONTRIBUTING.md',
  '.prettierrc.json',
];

const result = spawnSync('npm', ['exec', '--', 'prettier', '--write', ...patterns], {
  cwd: ROOT,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});
process.exit(result.status ?? 1);
