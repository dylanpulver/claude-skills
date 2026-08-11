#!/usr/bin/env node
// domain-scout availability checker. Multi-signal, no API key needed, reliable across TLDs incl .ai:
//   1. DNS NS lookup  — registered domains always have nameservers → has-NS = taken (definitive, fast).
//   2. RDAP           — structured JSON; clean 404 = available, 200 = taken (authoritative where supported).
//   3. whois fallback — text parse, last resort for TLDs RDAP doesn't cover.
// Usage:
//   node scout.mjs check <domain> [<domain> ...]
//   node scout.mjs base <name> [--tlds com,co,io,ai] [--prefixes get,use,try,join,hq]
// Availability is confirmed at purchase; this is a fast filter, not a registry guarantee.
import { promises as dns } from 'node:dns';
import { execFile } from 'node:child_process';

// ---- signal 1: DNS nameservers (registered domains have them) ----
async function nsStatus(domain) {
  try {
    const ns = await dns.resolveNs(domain);
    return ns && ns.length ? 'has-ns' : 'no-ns';
  } catch (e) {
    if (e.code === 'ENOTFOUND' || e.code === 'ENODATA') return 'no-ns'; // not in DNS → likely free
    return 'dns-error';
  }
}

// ---- signal 2: RDAP (modern structured whois) ----
async function rdapStatus(domain) {
  try {
    const r = await fetch('https://rdap.org/domain/' + encodeURIComponent(domain),
      { redirect: 'follow', signal: AbortSignal.timeout(9000), headers: { accept: 'application/rdap+json' } });
    if (r.status === 200) return 'taken';
    if (r.status === 404) {
      const t = await r.text().catch(() => '');
      // registry "domain not found" is RDAP JSON; an unsupported TLD is a bare rdap.org 404
      return /errorcode|rdapconformance|not\s*found|does not exist|no object/i.test(t) ? 'available' : 'unknown';
    }
    return 'unknown';
  } catch { return 'unknown'; }
}

// ---- signal 3: whois (last resort) ----
const AVAIL = /(no match|not found|no data found|no entries found|status:\s*(free|available)|is available for)/i;
const TAKEN = /(creation date|created on|registry domain id|registrar:|registrar whois|domain status:\s*(ok|client|server))/i;
function whoisStatus(domain) {
  return new Promise((resolve) => {
    execFile('whois', [domain], { timeout: 12000, maxBuffer: 1 << 20 }, (err, stdout = '', stderr = '') => {
      const text = (stdout + '\n' + stderr).toString();
      if (AVAIL.test(text)) return resolve('AVAILABLE');
      if (TAKEN.test(text)) return resolve('taken');
      return resolve('unknown');
    });
  });
}

// ---- combine ----
async function check(domain) {
  const ns = await nsStatus(domain);
  if (ns === 'has-ns') return 'taken';                 // definitive
  const rd = await rdapStatus(domain);
  if (rd === 'taken') return 'taken';
  if (rd === 'available') return 'AVAILABLE';
  if (ns === 'no-ns') {                                // no NS + RDAP unsure → confirm with whois, else available
    const w = await whoisStatus(domain);
    return w === 'taken' ? 'taken' : 'AVAILABLE';
  }
  return 'unknown';                                     // dns-error + rdap unknown → genuinely unsure, re-check
}

async function pool(items, worker, size = 8) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (i < items.length) { const idx = i++; out[idx] = await worker(items[idx]); }
  }));
  return out;
}

function arg(name, def) { const i = process.argv.indexOf(`--${name}`); return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : def; }
function buildBase(name) {
  const tlds = arg('tlds', 'com,co,io,ai').split(',').map((s) => s.trim()).filter(Boolean);
  const prefixes = arg('prefixes', 'get,use,try,join,hq').split(',').map((s) => s.trim()).filter(Boolean);
  const set = new Set();
  for (const t of tlds) set.add(`${name}.${t}`);
  for (const p of prefixes) set.add(p === 'hq' ? `${name}hq.com` : `${p}${name}.com`);
  return [...set];
}

const [, , mode, ...rest] = process.argv;
let domains;
if (mode === 'check') domains = rest.filter((d) => d.includes('.'));
else if (mode === 'base' && rest[0]) domains = buildBase(rest[0].toLowerCase());
else { console.error('usage: scout.mjs check <domain...> | base <name> [--tlds ..] [--prefixes ..]'); process.exit(1); }

const results = await pool(domains, async (d) => ({ d, status: await check(d) }));
const rank = { AVAILABLE: 0, unknown: 1, taken: 2 };
results.sort((a, b) => rank[a.status] - rank[b.status] || a.d.localeCompare(b.d));
const pad = Math.max(...results.map((r) => r.d.length));
for (const r of results) {
  const tag = r.status === 'AVAILABLE' ? 'AVAILABLE ✓' : r.status === 'taken' ? 'taken' : 'unknown (re-check)';
  console.log(`${r.d.padEnd(pad)}  ${tag}`);
}
const avail = results.filter((r) => r.status === 'AVAILABLE').map((r) => r.d);
console.log(`\n${avail.length} available: ${avail.join(', ') || '(none — try more variants)'}`);
