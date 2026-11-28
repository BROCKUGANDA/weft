#!/usr/bin/env node
/**
 * CI structural validation for apps/weft-spatial.
 *
 * Unity and the PICO SDK are NOT available in CI. This script validates the
 * project structure and performs a lightweight C# syntax lint (balanced
 * delimiters, no tabs, trailing newline). It is not a Unity build.
 * Use --strict in CI so a missing project fails instead of skipping.
 */
import { readFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PROJECT = join(ROOT, 'apps', 'weft-spatial');
const strict = process.argv.includes('--strict');

if (!existsSync(PROJECT)) {
  if (strict) {
    console.error('FAIL  apps/weft-spatial is missing (expected Unity project)');
    process.exit(1);
  }
  console.log('SKIP  Unity project not present yet (apps/weft-spatial)');
  process.exit(0);
}

const issues = [];
const notes = [];

async function list(dir, base = dir) {
  const out = [];
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (entry.name === 'Library' || entry.name === 'Temp' || entry.name === 'Logs') continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await list(full, base)));
    else out.push(full);
  }
  return out;
}

for (const required of [
  'ProjectSettings/ProjectVersion.txt',
  'Packages/manifest.json',
  'Assets/Scripts',
  'Assets/Scenes',
]) {
  if (!existsSync(join(PROJECT, required))) issues.push(`missing ${required}`);
}

const versionFile = join(PROJECT, 'ProjectSettings', 'ProjectVersion.txt');
if (existsSync(versionFile)) {
  const text = await readFile(versionFile, 'utf8');
  // Unity 6 declares versions such as 6000.0.32f1 (not "6.x").
  if (!/m_EditorVersion:\s*(?:6\.|6000\.)/.test(text)) {
    issues.push('ProjectVersion.txt does not declare Unity 6');
  }
  else notes.push('Unity 6 declared');
}

const manifestFile = join(PROJECT, 'Packages', 'manifest.json');
if (existsSync(manifestFile)) {
  try {
    const manifest = JSON.parse(await readFile(manifestFile, 'utf8'));
    if (!manifest.dependencies || typeof manifest.dependencies !== 'object') {
      issues.push('Packages/manifest.json has no dependencies object');
    } else {
      notes.push(`${Object.keys(manifest.dependencies).length} packages declared`);
    }
  } catch (error) {
    issues.push(`Packages/manifest.json is invalid JSON: ${error.message}`);
  }
}

const files = await list(PROJECT);
const cs = files.filter((f) => f.endsWith('.cs'));
const scenes = files.filter((f) => f.endsWith('.unity'));
if (!cs.length) issues.push('no C# sources found');
if (!scenes.length) issues.push('no Unity scenes found');
notes.push(`${cs.length} C# files, ${scenes.length} scenes`);

/** Strip comments and literals with a single scanner (regexes mis-handle '"'). */
function stripNoise(source) {
  let out = '';
  let i = 0;
  while (i < source.length) {
    const c = source[i];
    const next = source[i + 1];
    if (c === '/' && next === '/') {
      while (i < source.length && source[i] !== '\n') i++;
      continue;
    }
    if (c === '/' && next === '*') {
      i += 2;
      while (i < source.length && !(source[i] === '*' && source[i + 1] === '/')) i++;
      i += 2;
      continue;
    }
    if (c === '@' && next === '"') {
      i += 2;
      while (i < source.length) {
        if (source[i] === '"' && source[i + 1] === '"') {
          i += 2;
          continue;
        }
        if (source[i] === '"') {
          i++;
          break;
        }
        i++;
      }
      out += '""';
      continue;
    }
    if (c === '"' || c === "'") {
      const quote = c;
      i++;
      while (i < source.length) {
        if (source[i] === '\\') {
          i += 2;
          continue;
        }
        if (source[i] === quote) {
          i++;
          break;
        }
        i++;
      }
      out += quote === '"' ? '""' : "''";
      continue;
    }
    out += c;
    i++;
  }
  return out;
}

function balanced(text) {
  const pairs = { ')': '(', ']': '[', '}': '{' };
  const stack = [];
  for (const ch of stripNoise(text)) {
    if (ch === '(' || ch === '[' || ch === '{') stack.push(ch);
    else if (pairs[ch]) {
      if (stack.pop() !== pairs[ch]) return false;
    }
  }
  return stack.length === 0;
}

for (const file of cs) {
  const text = await readFile(file, 'utf8');
  const name = file.replace(ROOT, '').replace(/\\/g, '/');
  if (text.includes('\t')) issues.push(`${name}: tabs are not allowed in C# sources`);
  if (!text.endsWith('\n')) issues.push(`${name}: missing trailing newline`);
  if (!balanced(text)) issues.push(`${name}: unbalanced delimiters`);
}

if (issues.length) {
  console.error(`FAIL  Unity structure validation found ${issues.length} issue(s):`);
  for (const issue of issues.slice(0, 20)) console.error(`      - ${issue}`);
  process.exit(1);
}

console.log(`PASS  Unity structure valid (${notes.join('; ')}). This is NOT an APK build.`);
