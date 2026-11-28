#!/usr/bin/env node
/**
 * Start the local Docker Compose stack.
 *
 *   node scripts/dev-up.mjs [profile[,profile]] [-- extra compose up args]
 *
 * Defaults to the `core` profile. The developer override file is included so
 * source mounts and reload commands are active.
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const profiles = (process.argv[2] || 'core').split(',').filter(Boolean);
const extra = process.argv.slice(3);

const probe = spawnSync('docker', ['version', '--format', '{{.Server.Version}}'], {
  cwd: ROOT,
  encoding: 'utf8',
  shell: process.platform === 'win32',
});
if (probe.error || probe.status !== 0) {
  console.error('ERROR: Docker is not installed or the daemon is not running.');
  console.error('       Install Docker Desktop, start it, then retry.');
  process.exit(1);
}

const args = ['compose', '-f', 'infrastructure/docker/docker-compose.yml',
  '-f', 'infrastructure/docker/docker-compose.override.yml'];
if (existsSync(join(ROOT, 'infrastructure', 'docker', '.env'))) {
  args.push('--env-file', 'infrastructure/docker/.env');
}
for (const profile of profiles) args.push('--profile', profile);
args.push('up', '--detach', ...extra);

const result = spawnSync('docker', args, {
  cwd: ROOT,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});
process.exit(result.status ?? 1);
