#!/usr/bin/env node
// Spaceship DNS for Vercel + domain buy. Needs env SPACESHIP_API_KEY and SPACESHIP_API_SECRET
// (TWO creds: the API uses X-API-Key AND X-API-Secret headers, not a single token).
//   node spaceship.mjs get <domain>          # list DNS records
//   node spaceship.mjs dns-vercel <domain>   # point apex + www at Vercel, cleaning stale records, verified
//   node spaceship.mjs buy <domain>          # prints the purchase link (money action stays manual by default)
//
// Gotchas baked in (learned the hard way):
//  - CNAME field is `cname`, NOT `target`.
//  - PUT is ADDITIVE (upsert), so stale @ A / www CNAME records must be DELETEd first or you get duplicates.
//  - Vercel's CURRENT apex IPs are 216.150.1.1 / 216.150.16.1. The classic 76.76.21.21 is deprecated and
//    may not serve — using it is why an apex "verifies" but returns nothing.
const KEY = process.env.SPACESHIP_API_KEY, SECRET = process.env.SPACESHIP_API_SECRET;
const BASE = 'https://spaceship.dev/api/v1';
const APEX_IPS = ['216.150.1.1', '216.150.16.1'];
const WWW_CNAME = 'cname.vercel-dns.com';

function needCreds() { if (!KEY || !SECRET) { console.error('set SPACESHIP_API_KEY and SPACESHIP_API_SECRET'); process.exit(1); } }
const H = () => ({ 'X-API-Key': KEY, 'X-API-Secret': SECRET, 'Content-Type': 'application/json' });

async function getRecords(domain) {
  const r = await fetch(`${BASE}/dns/records/${domain}?take=500&skip=0`, { headers: H() });
  if (!r.ok) { console.error('get failed', r.status, (await r.text()).slice(0, 300)); process.exit(1); }
  return (await r.json()).items || [];
}

async function del(domain, items) {
  if (!items.length) return;
  const body = items.map((r) => ({ type: r.type, name: r.name, ...(r.address ? { address: r.address } : {}), ...(r.cname ? { cname: r.cname } : {}) }));
  const r = await fetch(`${BASE}/dns/records/${domain}`, { method: 'DELETE', headers: H(), body: JSON.stringify(body) });
  if (r.status !== 204) console.error('delete warning', r.status, (await r.text()).slice(0, 200));
}

async function put(domain, items) {
  const r = await fetch(`${BASE}/dns/records/${domain}`, { method: 'PUT', headers: H(), body: JSON.stringify({ force: true, items }) });
  if (r.status !== 204) { console.error('put failed', r.status, (await r.text()).slice(0, 300)); process.exit(1); }
}

function show(items) {
  for (const r of items) console.log('  ', r.type, r.name, '->', r.address || r.cname || r.value, 'ttl', r.ttl);
  console.log('  TOTAL:', items.length);
}

async function dnsVercel(domain) {
  needCreds();
  const cur = await getRecords(domain);
  // remove stale @ A and www CNAME so the additive PUT doesn't leave duplicates
  const stale = cur.filter((r) => (r.name === '@' && r.type === 'A') || (r.name === 'www' && r.type === 'CNAME'));
  await del(domain, stale);
  await put(domain, [
    ...APEX_IPS.map((ip) => ({ type: 'A', name: '@', address: ip, ttl: 3600 })),
    { type: 'CNAME', name: 'www', cname: WWW_CNAME, ttl: 3600 },
  ]);
  console.log('DNS set. Final zone:');
  show(await getRecords(domain));
}

const [, , cmd, domain] = process.argv;
if (cmd === 'get' && domain) { needCreds(); show(await getRecords(domain)); }
else if (cmd === 'dns-vercel' && domain) await dnsVercel(domain);
else if (cmd === 'buy' && domain) {
  console.log(`Buy ${domain} here (money action — do it in the browser and confirm):`);
  console.log(`  https://www.spaceship.com/domain-search/?query=${domain}`);
  console.log('(API-buy can be wired once the Spaceship purchase endpoint is verified; kept manual on purpose.)');
} else { console.error('usage: spaceship.mjs get <domain> | dns-vercel <domain> | buy <domain>'); process.exit(1); }
