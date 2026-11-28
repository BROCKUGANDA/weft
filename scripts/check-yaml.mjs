#!/usr/bin/env node
/**
 * Parse every YAML file in infrastructure/ and .github/ with Python + PyYAML.
 * If neither is available the check SKIPs with a clear message instead of
 * pretending validation happened.
 */
import { readdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

async function yamlFiles(dir, base = dir) {
  const out = [];
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await yamlFiles(full, base)));
    else if (/\.ya?ml$/i.test(entry.name)) out.push(relative(base, full).replace(/\\/g, '/'));
  }
  return out;
}

// Keep paths relative to the repository root so join(ROOT, file) resolves.
const files = [
  ...(await yamlFiles(join(ROOT, 'infrastructure'), ROOT)),
  ...(await yamlFiles(join(ROOT, '.github'), ROOT)),
].sort();

if (!files.length) {
  console.log('SKIP  no YAML files found');
  process.exit(0);
}

const code = [
  'import sys, yaml',
  'failed = []',
  'for path in sys.argv[1:]:',
  '    try:',
  '        with open(path, encoding="utf-8") as handle:',
  '            for _ in yaml.safe_load_all(handle):',
  '                pass',
  '    except Exception as exc:',
  '        failed.append(f"{path}: {exc}")',
  'if failed:',
  '    print("\\n".join(failed), file=sys.stderr)',
  '    sys.exit(1)',
  'print(f"parsed {len(sys.argv) - 1} YAML files")',
].join('\n');

for (const python of ['python', 'python3']) {
  const result = spawnSync(python, ['-c', code, ...files.map((f) => join(ROOT, f))], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  if (result.error || result.status === null) continue;
  const text = `${result.stdout ?? ''}${result.stderr ?? ''}`;
  if (/No module named ['"]?yaml/i.test(text)) {
    console.log('SKIP  PyYAML not installed; YAML syntax not validated here');
    process.exit(0);
  }
  if (result.status !== 0) {
    console.error(`FAIL  YAML parse errors:\n${text.trim()}`);
    process.exit(1);
  }
  console.log(`PASS  ${text.trim()} (${files.length} discovered)`);
  process.exit(0);
}

console.log('SKIP  python/PyYAML unavailable; YAML syntax not validated here');
