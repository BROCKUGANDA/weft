#!/usr/bin/env node
/**
 * Local verification sweep: typecheck, tests, contract/glyph/matrix drift,
 * YAML syntax, Unity structure and (optionally) live service reachability.
 *
 * Prints one PASS/FAIL/SKIP line per check and a single final verdict.
 * Live services are optional: if nothing is listening, that check is skipped
 * with a clear message. Real contract/glyph drift always fails.
 *
 * `--strict` (or VERIFY_STRICT=1, used by CI) turns every SKIP into a
 * failure except the live-services probe, which stays tolerable because
 * service reachability is environment-dependent; the provisioned-smoke CI
 * job covers live services explicitly. Strict mode also forwards
 * `--strict` to checks that support it (edge-case matrix).
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import net from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const strict = process.argv.includes('--strict') || process.env.VERIFY_STRICT === '1';
const results = [];

function childEnv() {
  const existing = process.env.NODE_OPTIONS ?? '';
  const options = existing.includes('--experimental-strip-types')
    ? existing
    : `${existing} --experimental-strip-types`.trim();
  return { ...process.env, NODE_OPTIONS: options };
}

function detail(output) {
  const lines = output.split('\n').filter(Boolean);
  const useful = lines.filter((line) =>
    /error TS|FAIL |AssertionError|Error:|npm error code|failed|^\s*- /.test(line),
  );
  return (useful.length ? useful : lines).slice(0, 6).join(' | ');
}

function script(label, file, args = []) {
  const result = spawnSync(process.execPath, [join(ROOT, 'scripts', file), ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    env: childEnv(),
  });
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`.trim();
  if (result.status !== 0) return failResult(label, detail(output) || `exit ${result.status}`);
  const skip = output.split('\n').find((line) => line.startsWith('SKIP'));
  if (skip) return { label, status: 'SKIP', detail: skip.replace(/^SKIP\s*/, '') };
  return { label, status: 'PASS', detail: output.split('\n')[0] || 'ok' };
}

function command(label, cmd, args, cwd = ROOT) {
  // Quote executable paths containing spaces (repository paths on Windows
  // routinely do); shell:true concatenates without escaping.
  const exe = /[\s"]/.test(cmd) ? `"${cmd}"` : cmd;
  const result = spawnSync(exe, args, {
    cwd,
    encoding: 'utf8',
    shell: process.platform === 'win32',
  });
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`.trim();
  if (result.status !== 0) return failResult(label, detail(output) || `exit ${result.status}`);
  return { label, status: 'PASS', detail: output.split('\n')[0] || 'ok' };
}

function failResult(label, message) {
  return { label, status: 'FAIL', detail: message };
}

function workspaceDirs() {
  const dirs = [join(ROOT, 'packages'), join(ROOT, 'services')];
  const out = [];
  for (const dir of dirs) {
    if (!existsSync(dir)) continue;
    for (const name of readdirSync(dir)) out.push(join(dir, name));
  }
  out.push(join(ROOT, 'apps', 'weft-studio'));
  return out.filter((dir) => existsSync(join(dir, 'package.json')));
}

function workspacesWithTest() {
  return workspaceDirs().filter((dir) => {
    try {
      const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
      return Boolean(pkg.scripts?.test);
    } catch {
      return false;
    }
  });
}

function probe(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ host: '127.0.0.1', port });
    const done = (value) => {
      socket.destroy();
      resolve(value);
    };
    socket.setTimeout(700);
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
    socket.once('timeout', () => done(false));
  });
}

async function liveCheck() {
  const watched = [
    ['core-api', 4000],
    ['gateway', 4001],
    ['postgres', 5432],
    ['redis', 6379],
  ];
  const flags = await Promise.all(watched.map(([, port]) => probe(port)));
  const up = watched.filter(([, port], i) => flags[i]).map(([name]) => name);
  if (!up.length) {
    return {
      label: 'live services',
      status: 'SKIP',
      tolerableSkip: true,
      detail: 'nothing listening on 4000/4001/5432/6379 (start with `make compose-up PROFILE=core`)',
    };
  }
  // A bare TCP connect is never a PASS: something else may own the port
  // (e.g. an unrelated local Postgres on 5432). Only an HTTP 200 from the
  // core-api health route proves the WEFT stack is live.
  if (up.includes('core-api')) {
    try {
      const response = await fetch('http://127.0.0.1:4000/api/v1/platform/health', {
        signal: AbortSignal.timeout(2000),
      });
      if (response.status === 200) {
        return {
          label: 'live services',
          status: 'PASS',
          detail: `reachable: ${up.join(', ')}; health endpoint HTTP 200`,
        };
      }
    } catch {
      // fall through to SKIP below
    }
  }
  return {
    label: 'live services',
    status: 'SKIP',
    tolerableSkip: true,
    detail: `port open (${up.join(', ')}), HTTP health not 200`,
  };
}

// ------------------------------------------------------------------- checks
if (!existsSync(join(ROOT, 'node_modules', 'typescript'))) {
  results.push({
    label: 'typecheck',
    status: 'SKIP',
    detail: 'dependencies not installed; run `npm ci` first',
  });
} else {
  results.push(command('typecheck', 'npm', ['run', 'typecheck']));
}

results.push(command('lint', 'npm', ['run', 'lint']));

const pythonExe =
  process.platform === 'win32'
    ? join(ROOT, 'services', 'agent-runtime', '.venv', 'Scripts', 'python.exe')
    : join(ROOT, 'services', 'agent-runtime', '.venv', 'bin', 'python');
if (!existsSync(pythonExe)) {
  results.push({
    label: 'python-tests',
    status: 'SKIP',
    detail: 'agent-runtime venv python absent (services/agent-runtime/.venv)',
  });
} else {
  results.push(
    command('python-tests', pythonExe, ['-m', 'pytest', '-q'], join(ROOT, 'services', 'agent-runtime')),
  );
}

results.push(command('build-core', 'npm', ['run', 'build', '-w', 'services/core-api']));

if (!workspacesWithTest().length) {
  results.push({
    label: 'tests',
    status: 'SKIP',
    detail: 'no workspace declares a test script yet',
  });
} else {
  results.push(command('tests', 'npm', ['test']));
}

results.push(script('contract (openapi)', 'check-openapi.mjs'));
results.push(script('glyph assets', 'check-glyphs.mjs'));
results.push(script('vocabulary parity', 'check-vocabulary-parity.mjs'));
results.push(script('edge matrix', 'check-edge-matrix.mjs', strict ? ['--strict'] : []));
results.push(script('yaml syntax', 'check-yaml.mjs'));
results.push(script('unity structure', 'check-unity-structure.mjs'));
results.push(await liveCheck());

// ------------------------------------------------------------------ summary
const width = Math.max(...results.map((r) => r.label.length));
console.log('\nWEFT verification');
for (const result of results) {
  console.log(`  ${result.status.padEnd(4)}  ${result.label.padEnd(width)}  ${result.detail}`);
}
const failed = results.filter((r) => r.status === 'FAIL');
const skipped = results.filter((r) => r.status === 'SKIP');
const strictSkips = strict ? skipped.filter((r) => !r.tolerableSkip) : [];
console.log(
  `\nSummary: ${results.length - failed.length - skipped.length} passed, ` +
    `${failed.length} failed, ${skipped.length} skipped` +
    `${strict ? ` (strict: ${strictSkips.length} non-tolerable)` : ''}.`,
);
if (failed.length) {
  console.log('VERIFY: FAIL');
  process.exit(1);
}
if (strictSkips.length) {
  console.log(`VERIFY: FAIL (strict: skipped ${strictSkips.map((r) => r.label).join(', ')})`);
  process.exit(1);
}
console.log('VERIFY: PASS');
process.exit(0);
