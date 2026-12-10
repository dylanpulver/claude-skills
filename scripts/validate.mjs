#!/usr/bin/env node
// Structural validation for the marketplace: marketplace.json parses, every listed
// plugin dir exists with a valid plugin.json, and every SKILL.md has name+description
// frontmatter. Exits non-zero on any failure.
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let fails = 0;
const fail = (msg) => { console.error(`FAIL: ${msg}`); fails++; };
const pass = (msg) => console.log(`  ok: ${msg}`);

// 1. marketplace.json is valid JSON with a plugins array
const mpPath = join(ROOT, '.claude-plugin', 'marketplace.json');
let marketplace;
try {
  marketplace = JSON.parse(readFileSync(mpPath, 'utf8'));
  pass('marketplace.json parses');
} catch (e) {
  fail(`marketplace.json: ${e.message}`);
  process.exit(1);
}
if (!Array.isArray(marketplace.plugins) || marketplace.plugins.length === 0) {
  fail('marketplace.json has no plugins array');
}

if (!marketplace.owner?.name) fail('marketplace.json has no owner.name; Claude Code refuses to add it');

// 2. every listed plugin dir exists with a valid plugin.json
for (const p of marketplace.plugins ?? []) {
  const dir = join(ROOT, p.source);
  if (!existsSync(dir) || !statSync(dir).isDirectory()) { fail(`plugin dir missing: ${p.source}`); continue; }
  const pj = join(dir, '.claude-plugin', 'plugin.json');
  try {
    const parsed = JSON.parse(readFileSync(pj, 'utf8'));
    if (!parsed.name) fail(`${p.source}: plugin.json missing name`);
    else pass(`${p.name}: plugin.json valid`);
  } catch (e) {
    fail(`${p.source}/.claude-plugin/plugin.json: ${e.message}`);
  }
}

// 3. every SKILL.md under plugins/ has name + description frontmatter
const skillFiles = [];
(function walk(d) {
  for (const e of readdirSync(d, { withFileTypes: true })) {
    const f = join(d, e.name);
    if (e.isDirectory()) walk(f);
    else if (e.name === 'SKILL.md') skillFiles.push(f);
  }
})(join(ROOT, 'plugins'));

if (skillFiles.length === 0) fail('no SKILL.md files found under plugins/');
for (const f of skillFiles) {
  const rel = f.slice(ROOT.length + 1);
  const src = readFileSync(f, 'utf8');
  const m = src.match(/^---\n([\s\S]*?)\n---/);
  if (!m) { fail(`${rel}: no frontmatter block`); continue; }
  const has = (k) => new RegExp(`^${k}\\s*:\\s*\\S`, 'm').test(m[1]);
  if (!has('name')) fail(`${rel}: frontmatter missing name`);
  else if (!has('description')) fail(`${rel}: frontmatter missing description`);
  else pass(rel);
}

console.log(fails === 0 ? `\nAll checks passed (${skillFiles.length} skills).` : `\n${fails} check(s) FAILED.`);
process.exit(fails === 0 ? 0 : 1);
