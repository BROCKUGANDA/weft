#!/usr/bin/env node
/**
 * Cross-platform wrapper for the Python live-provider smoke test.
 * Prefers the agent-runtime virtualenv, falls back to `python` on PATH.
 * Extra CLI arguments are forwarded (e.g. --provider openai --model gpt-4o-mini).
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SCRIPT = join(ROOT, 'services', 'agent-runtime', 'scripts', 'provider_smoke.py');
const candidates = [
  process.env.WEFT_PYTHON,
  join(ROOT, 'services', 'agent-runtime', '.venv', 'Scripts', 'python.exe'),
  join(ROOT, 'services', 'agent-runtime', '.venv', 'bin', 'python'),
  'python',
].filter(Boolean);

const python = candidates.find((candidate) => {
  if (candidate === 'python') return true;
  return existsSync(candidate);
});

// No shell: paths in this repository contain spaces and spawning directly
// avoids quoting bugs (and mirrors the secret-run execution model).
const result = spawnSync(python, [SCRIPT, ...process.argv.slice(2)], {
  cwd: ROOT,
  stdio: 'inherit',
});
process.exit(result.status ?? 1);
