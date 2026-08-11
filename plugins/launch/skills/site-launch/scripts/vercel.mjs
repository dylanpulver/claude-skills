#!/usr/bin/env node
// Vercel deploy + domain attach via REST API (the CLI is flaky with tokens; the API is not).
//   node vercel.mjs deploy <dir> <project-name>     # deploy every file in <dir> to production
//   node vercel.mjs domain <project-name> <domain>  # attach a domain to the project
//   node vercel.mjs wait   <deploymentId>           # poll until READY
// Needs env VERCEL_TOKEN = an ACCOUNT token (starts with vcp_), NOT an AI-Gateway key (vck_):
// a vck_ key authenticates but 403s on "create a project". Make it at vercel.com/account/settings/tokens.
import fs from 'node:fs';
import path from 'node:path';

const TOKEN = process.env.VERCEL_TOKEN;
if (!TOKEN) { console.error('set VERCEL_TOKEN (account token, vcp_...)'); process.exit(1); }
const API = 'https://api.vercel.com';
const BIN = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.woff', '.woff2', '.ttf', '.otf', '.pdf']);

async function api(method, url, body) {
  const r = await fetch(API + url, {
    method,
    headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  let json; try { json = JSON.parse(text); } catch { json = { raw: text }; }
  return { ok: r.ok, status: r.status, json };
}

function walk(dir, base = dir, out = []) {
  for (const name of fs.readdirSync(dir)) {
    if (name.startsWith('_') || name.startsWith('.')) continue; // skip _head.html, dotfiles
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) walk(full, base, out);
    else out.push({ full, rel: path.relative(base, full) });
  }
  return out;
}

async function deploy(dir, name) {
  const files = walk(dir).map(({ full, rel }) => {
    const ext = path.extname(full).toLowerCase();
    return BIN.has(ext)
      ? { file: rel, data: fs.readFileSync(full).toString('base64'), encoding: 'base64' }
      : { file: rel, data: fs.readFileSync(full, 'utf8') };
  });
  const { ok, status, json } = await api('POST', '/v13/deployments', {
    name, target: 'production', files, projectSettings: { framework: null },
  });
  if (!ok) { console.error('deploy failed', status, JSON.stringify(json).slice(0, 500)); process.exit(1); }
  console.log('deployment:', json.id, '| project:', json.projectId, '| url:', json.url);
  await wait(json.id);
  console.log('production alias will be: https://' + name + '-<owner>.vercel.app (and any attached domain)');
}

async function wait(id) {
  for (let i = 0; i < 30; i++) {
    const { json } = await api('GET', `/v13/deployments/${id}`);
    if (json.readyState === 'READY') { console.log('READY'); return; }
    if (json.readyState === 'ERROR') { console.error('build ERROR'); process.exit(1); }
    await new Promise((r) => setTimeout(r, 4000));
  }
  console.error('timed out waiting for READY');
}

async function domain(project, dom) {
  const { ok, json } = await api('POST', `/v10/projects/${project}/domains`, { name: dom });
  if (!ok && json?.error?.code !== 'domain_already_in_use') {
    console.error('attach failed', JSON.stringify(json).slice(0, 400)); process.exit(1);
  }
  console.log(`${dom} -> ${json.verified ? 'verified' : 'PENDING (set DNS)'}${json.error ? ' | ' + json.error.code : ''}`);
}

const [, , cmd, a, b] = process.argv;
if (cmd === 'deploy' && a && b) await deploy(a, b);
else if (cmd === 'domain' && a && b) await domain(a, b);
else if (cmd === 'wait' && a) await wait(a);
else { console.error('usage: vercel.mjs deploy <dir> <name> | domain <project> <domain> | wait <id>'); process.exit(1); }
