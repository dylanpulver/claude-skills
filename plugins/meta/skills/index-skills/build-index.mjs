#!/usr/bin/env node
// build-index — deterministically regenerate your skills repo's skills-index.md by scanning all
// installed skills. No LLM needed (the /index-skills SKILL.md remains the richer, conflict-aware
// version for on-demand use); this is the automatable core that a daily hook runs to prevent drift.
//
// Scans: (1) marketplace plugins (highest version each), (2) your custom skills-repo plugins,
// (3) project-level skills (pruned of node_modules/.git/build/worktrees, deduped by repo+name).
//
// Configure via env vars: SKILLS_REPO (default ~/Repos/claude-skills), REPOS_ROOT (default ~/Repos).

import { existsSync, readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, basename, sep } from 'node:path';
import { execSync } from 'node:child_process';

const HOME = homedir();
const SKILLS_REPO = process.env.SKILLS_REPO || join(HOME, 'Repos', 'claude-skills');
const OUT = join(SKILLS_REPO, 'skills-index.md');
const MP_CACHE = join(HOME, '.claude', 'plugins', 'cache', 'claude-plugins-official');
const CUSTOM = join(SKILLS_REPO, 'plugins');
const REPOS = process.env.REPOS_ROOT || join(HOME, 'Repos');

function frontmatter(file) {
  let txt = '';
  try { txt = readFileSync(file, 'utf8'); } catch { return {}; }
  const m = txt.match(/^---\n([\s\S]*?)\n---/);
  if (!m) return {};
  const fm = {};
  for (const line of m[1].split('\n')) {
    const mm = line.match(/^([a-zA-Z0-9_-]+):\s*(.*)$/);
    if (mm) fm[mm[1]] = mm[2].replace(/^["']|["']$/g, '').trim();
  }
  return fm;
}
const trunc = (s, n = 90) => { s = (s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const row = (fm) => {
  const hidden = /true/i.test(fm['disable-model-invocation'] || '') ? 'Yes' : 'No';
  const slash = fm['argument-hint'] !== undefined ? `/${fm.name}` : '—';
  const type = (fm.role === 'router') ? 'router' : 'leaf';
  return `| ${fm.name || '?'} | ${type} | ${hidden} | ${slash} | ${trunc(fm.description)} |`;
};
const HEAD = '| Skill | Type | Hidden | Slash Cmd | Description |\n|---|---|---|---|---|';

// find SKILL.md files, robustly, via shell find
function findSkills(root, args) {
  try {
    return execSync(`find "${root}" ${args} 2>/dev/null`, { encoding: 'utf8' }).trim().split('\n').filter(Boolean);
  } catch { return []; }
}

// ---- Location 1: marketplace, highest version per plugin --------------------
const mpSkills = {}; // plugin -> {version, skills:[fm]}
if (existsSync(MP_CACHE)) {
  for (const plugin of readdirSync(MP_CACHE)) {
    const pdir = join(MP_CACHE, plugin);
    let versions = [];
    try { versions = readdirSync(pdir).filter((v) => { try { return statSync(join(pdir, v)).isDirectory(); } catch { return false; } }); } catch { continue; }
    if (!versions.length) continue;
    versions.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    const ver = versions[versions.length - 1];
    const sdir = join(pdir, ver, 'skills');
    const files = findSkills(sdir, '-path "*/skills/*/SKILL.md" -type f');
    if (files.length) mpSkills[plugin] = { ver, skills: files.map(frontmatter).filter((f) => f.name) };
  }
}

// ---- Location 2: custom claude-skills plugins ------------------------------
const customSkills = {}; // plugin -> [fm]
for (const f of findSkills(CUSTOM, '-path "*/skills/*/SKILL.md" -type f')) {
  const plugin = f.split(sep).slice(-4)[0];
  (customSkills[plugin] ||= []).push(frontmatter(f));
}

// ---- Location 3: project-level skills, pruned + deduped --------------------
const projSkills = {}; // repo -> Map(name -> fm)
// `atoms` prunes a very large corpus dir pattern — it never holds a .claude/skills, and
// walking it every daily refresh needlessly thrashes the disk (and contends with UserPromptSubmit hooks).
const prune = '\\( -name node_modules -o -name .git -o -name .next -o -name dist -o -name build -o -name worktrees -o -name atoms \\) -prune -o';
for (const f of findSkills(REPOS, `${prune} -path "*/.claude/skills/*/SKILL.md" -type f -print`)) {
  const rel = f.slice(REPOS.length + 1).split(sep);
  const repo = rel[0];
  const fm = frontmatter(f);
  const name = fm.name || basename(join(f, '..'));
  ((projSkills[repo] ||= new Map())).set(name, fm); // dedupe by name within repo
}

// ---- assemble --------------------------------------------------------------
let total = 0, hidden = 0, routers = 0, slash = 0;
// tally accumulates the stats counters (hidden/routers/slash); `total` is set explicitly from the
// section counts below, so tally must NOT touch it (doing so double-counts in the final message).
const tally = (fm) => { if (/true/i.test(fm['disable-model-invocation'] || '')) hidden++; if (fm.role === 'router') routers++; if (fm['argument-hint'] !== undefined) slash++; };

const L = [];
L.push('# Skills Index', '');
L.push(`Generated: ${new Date().toISOString().replace(/\.\d+Z$/, '')} (auto — via build-index.mjs)`);
const mpCount = Object.values(mpSkills).reduce((n, p) => n + p.skills.length, 0);
const cuCount = Object.values(customSkills).reduce((n, s) => n + s.length, 0);
const pjCount = Object.values(projSkills).reduce((n, m) => n + m.size, 0);
total = mpCount + cuCount + pjCount;
const sources = Object.keys(mpSkills).length + Object.keys(customSkills).length + Object.keys(projSkills).length;
L.push(`Total skills: ${total} across ${sources} sources`, '');

L.push('## Marketplace Plugins', '');
for (const [plugin, { ver, skills }] of Object.entries(mpSkills).sort()) {
  L.push(`### ${plugin} — ${ver}`, HEAD);
  for (const fm of skills.sort((a, b) => (a.name || '').localeCompare(b.name || ''))) { tally(fm); L.push(row(fm)); }
  L.push('');
}
L.push('## Custom Plugins (claude-skills)', '');
for (const [plugin, skills] of Object.entries(customSkills).sort()) {
  L.push(`### ${plugin}`, HEAD);
  for (const fm of skills.sort((a, b) => (a.name || '').localeCompare(b.name || ''))) { tally(fm); L.push(row(fm)); }
  L.push('');
}
L.push('## Project-Level Skills', '');
for (const [repo, m] of Object.entries(projSkills).sort()) {
  L.push(`### ${repo} (~/Repos/${repo}/)`, '| Skill | Description |', '|---|---|');
  for (const [name, fm] of [...m.entries()].sort()) { tally(fm); L.push(`| ${name} | ${trunc(fm.description)} |`); }
  L.push('');
}
L.push('## Statistics', '');
L.push(`- Marketplace skills: ${mpCount}`);
L.push(`- Custom skills: ${cuCount}`);
L.push(`- Project-level skills: ${pjCount} (across ${Object.keys(projSkills).length} repos)`);
L.push(`- Router skills: ${routers}`);
L.push(`- Hidden (non-model-invocable): ${hidden}`);
L.push(`- Slash-command invocable: ${slash}`);
L.push('', '> Conflict analysis is not auto-generated — run `/index-skills` or `/audit-skill` for the LLM-reviewed version.', '');

writeFileSync(OUT, L.join('\n'));
console.log(`wrote ${OUT} — ${total} skills across ${sources} sources`);
