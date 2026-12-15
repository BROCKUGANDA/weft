#!/usr/bin/env node
/**
 * Glyph drift check: regenerate the original glyph family in a temporary
 * directory and compare every generated asset with the committed assets.
 * Nothing under packages/ is modified.
 */
import { cp, mkdir, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PKG = join(ROOT, 'packages', 'glyph-assets');
const GENERATOR = join(PKG, 'scripts', 'generate-glyphs.mjs');
const ASSETS = join(PKG, 'assets');

async function walk(dir, base = dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(full, base)));
    else out.push(relative(base, full).replace(/\\/g, '/'));
  }
  return out.sort();
}

let temp;
try {
  temp = await mkdtemp(join(tmpdir(), 'weft-glyph-check-'));
  await mkdir(join(temp, 'scripts'), { recursive: true });
  await cp(GENERATOR, join(temp, 'scripts', 'generate-glyphs.mjs'));

  const result = spawnSync(process.execPath, [join(temp, 'scripts', 'generate-glyphs.mjs')], {
    cwd: temp,
    encoding: 'utf8',
  });
  if (result.status !== 0) {
    console.error(`FAIL  glyph generator exited ${result.status}`);
    console.error(result.stderr.trim());
    process.exit(1);
  }

  const expected = await walk(join(temp, 'assets'));
  const actual = await walk(ASSETS);
  const missing = expected.filter((f) => !actual.includes(f));
  const extra = actual.filter((f) => !expected.includes(f));
  const changed = [];
  const unsafe = [];
  for (const file of expected.filter((f) => actual.includes(f))) {
    const a = await readFile(join(temp, 'assets', file), 'utf8');
    const b = await readFile(join(ASSETS, file), 'utf8');
    if (a !== b) changed.push(file);
    // Generated glyph markup must stay inert: no scripts, event handlers, or hrefs.
    if (/<script|[\s]on\w+\s*=|[\s]href\s*=/i.test(a)) unsafe.push(file);
  }

  if (unsafe.length) {
    console.error('FAIL  generated glyph markup contains script/handler/href content');
    console.error(`      unsafe: ${unsafe.slice(0, 10).join(', ')}`);
    process.exit(1);
  }

  if (missing.length || extra.length || changed.length) {
    console.error('FAIL  glyph asset drift detected');
    if (missing.length) console.error(`      missing: ${missing.join(', ')}`);
    if (extra.length) console.error(`      extra:   ${extra.join(', ')}`);
    if (changed.length) console.error(`      changed: ${changed.slice(0, 10).join(', ')}`);
    console.error('      regenerate with: node packages/glyph-assets/scripts/generate-glyphs.mjs');
    process.exit(1);
  }
  console.log(`PASS  ${expected.length} generated glyph assets match the committed files`);
} catch (error) {
  console.error(`FAIL  glyph check could not run: ${error.message}`);
  process.exit(1);
} finally {
  if (temp) await rm(temp, { recursive: true, force: true });
}
