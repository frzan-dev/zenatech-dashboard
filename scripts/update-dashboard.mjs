#!/usr/bin/env node
/*
 * Validate data.json and embed it into index.html (between the DASHBOARD_DATA markers).
 * No dependencies; Node 18+.
 *
 *   node scripts/update-dashboard.mjs            validate data.json, embed into index.html
 *   node scripts/update-dashboard.mjs --stamp    also set meta.lastUpdated to now (Eastern) in data.json
 *   node scripts/update-dashboard.mjs --check    validate only, write nothing
 *   --data <path> --html <path>                  use other files
 *
 * Exits 1 (and writes nothing) on any error. Warnings are printed but do not block.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(name); return i >= 0 && args[i + 1] ? resolve(args[i + 1]) : def; };
const dataPath = opt('--data', resolve(root, 'data.json'));
const htmlPath = opt('--html', resolve(root, 'index.html'));
const STAMP = args.includes('--stamp');
const CHECK = args.includes('--check');

/* Keep in step with BLOCKED_DOMAINS / BLOCKED_PATHS in index.html. */
const BLOCKED_DOMAINS = ['zenatech.com', 'zenadrone.com', 'zenatech.ai', 'epazz.com', 'redcat.red', 'ondas.com', 'unusualmachines.com', 'skydio.com', 'eaglenxt.com', 'ageagle.com', 'draganfly.com', 'safeproai.com', 'avinc.com', 'kratosdefense.com', 'anduril.com'];
const BLOCKED_PATHS = /(?:^|\.)(?:x|twitter|linkedin|facebook|instagram|youtube)\.com\/(?:company\/|@)?zena(?:tech|drone)/i;
const TAB_IDS = ['investment', 'drones', 'competitors'];
const ENUMS = { platform: ['news', 'social', 'other'], country: ['US', 'CA', 'other'], sentiment: ['positive', 'neutral', 'negative'], kind: ['article', 'press-release', 'opinion'] };

const errors = [], warnings = [];
const err = m => errors.push(m), warn = m => warnings.push(m);

function urlProblem(u) {
  let url;
  try { url = new URL(u); } catch { return 'is not a valid URL'; }
  if (!/^https?:$/.test(url.protocol)) return 'must start with http(s)://';
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  if (BLOCKED_DOMAINS.some(d => host === d || host.endsWith('.' + d))) return `is a company-owned domain (${host}); third-party sources only`;
  if (BLOCKED_PATHS.test(host + url.pathname)) return 'is an official company social account; third-party sources only';
  return null;
}
function checkUrl(u, where) { const p = urlProblem(u); if (p) err(`${where}: url ${JSON.stringify(u)} ${p}`); }
const isDate = s => /^\d{4}-\d{2}(-\d{2})?$/.test(s);
const shift = (ymd, n) => { const [y, m, d] = ymd.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };

function nowEastern() {
  const d = new Date();
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(d).map(x => [x.type, x.value]));
  const wall = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  const off = Math.round((wall - d.getTime()) / 60000), a = Math.abs(off);
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}${off < 0 ? '-' : '+'}${String(Math.floor(a / 60)).padStart(2, '0')}:${String(a % 60).padStart(2, '0')}`;
}
function etDay(iso) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(iso)).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}

/* ---------- load ---------- */
let data;
try { data = JSON.parse(readFileSync(dataPath, 'utf8')); }
catch (e) { console.error(`✗ Cannot read ${dataPath}: ${e.message}`); process.exit(1); }

if (STAMP) { data.meta = data.meta || {}; data.meta.lastUpdated = nowEastern(); }

/* ---------- validate ---------- */
const meta = data.meta || {};
if (data.schemaVersion !== 1) warn('schemaVersion should be 1');
if (isNaN(Date.parse(meta.lastUpdated))) err('meta.lastUpdated must be an ISO date-time with offset, e.g. 2026-12-19T07:00:00-05:00');
const win = Number(meta.windowDays);
if (!Number.isInteger(win) || win < 7) err('meta.windowDays must be a whole number ≥ 7');
if (!Array.isArray(data.tabs) || !data.tabs.length) err('tabs must be a non-empty array');

const end = isNaN(Date.parse(meta.lastUpdated)) ? null : etDay(meta.lastUpdated);
const start = end && win ? shift(end, -(win - 1)) : null;
const inWindow = s => !start ? true : s.length === 10 ? s >= start && s <= end : s >= start.slice(0, 7) && s <= end.slice(0, 7);
const summary = [];

for (const [ti, tab] of (data.tabs || []).entries()) {
  const T = `tabs[${ti}]${tab?.id ? ` (${tab.id})` : ''}`;
  if (!tab || typeof tab.id !== 'string') { err(`${T}: missing id`); continue; }
  if (!tab.label) err(`${T}: missing label`);
  for (const m of ['reach', 'socialEcho']) {
    const x = tab[m];
    if (!x) { err(`${T}.${m}: missing`); continue; }
    if (!(Number(x.value) >= 0)) err(`${T}.${m}.value must be a number ≥ 0`);
    if (!Array.isArray(x.sources) || !x.sources.length) err(`${T}.${m}.sources: at least one source link is required`);
    (x.sources || []).forEach((s, i) => { if (!s.label) err(`${T}.${m}.sources[${i}]: missing label`); checkUrl(s.url, `${T}.${m}.sources[${i}]`); });
  }

  const cov = Array.isArray(tab.coverage) ? tab.coverage : (err(`${T}.coverage must be an array`), []);
  const seen = new Set();
  let counted = 0;
  cov.forEach((c, i) => {
    const W = `${T}.coverage[${i}]`;
    for (const f of ['title', 'outlet', 'url', 'date']) if (!c[f]) err(`${W}: missing ${f}`);
    if (c.url) { checkUrl(c.url, W); if (seen.has(c.url)) warn(`${W}: duplicate url`); seen.add(c.url); }
    if (c.date && !isDate(c.date)) err(`${W}: date must be YYYY-MM-DD (or YYYY-MM when only the month is known)`);
    for (const [f, ok] of Object.entries(ENUMS)) if (!ok.includes(c[f])) err(`${W}: ${f} must be one of ${ok.join(', ')} (got ${JSON.stringify(c[f])})`);
    if (c.date && isDate(c.date)) {
      if (end && c.date.length === 10 && c.date > end) warn(`${W}: dated after lastUpdated (${c.date})`);
      if (inWindow(c.date)) counted++; else warn(`${W}: ${c.date} is outside the ${win}-day window; it will be listed but not counted`);
    }
    if (tab.companies && c.companies) c.companies.forEach(id => { if (!tab.companies.some(x => x.id === id)) warn(`${W}: unknown company id ${id}`); });
  });

  const text = cov.filter(c => c.date && inWindow(c.date)).map(c => `${c.title} ${c.summary || ''}`.toLowerCase());
  for (const k of ['positive', 'neutral', 'negative']) {
    const list = tab.keywords?.[k];
    if (!Array.isArray(list)) { err(`${T}.keywords.${k} must be an array`); continue; }
    if (list.length > 10) warn(`${T}.keywords.${k}: only the first 10 are shown`);
    list.forEach(w => { if (!text.some(t => t.includes(String(w).toLowerCase()))) warn(`${T}.keywords.${k}: "${w}" matches no counted item, so its chip will show 0`); });
  }

  (tab.keyStories || []).forEach((s, i) => { checkUrl(s.url, `${T}.keyStories[${i}]`); if (s.date && !isDate(s.date)) err(`${T}.keyStories[${i}]: bad date`); });
  (tab.facts?.items || []).forEach((f, i) => { if (!f.label || !f.value) err(`${T}.facts.items[${i}]: label and value required`); checkUrl(f.url, `${T}.facts.items[${i}]`); });
  (tab.contracts?.items || []).forEach((c, i) => { if (!(c.valueUSD > 0)) err(`${T}.contracts.items[${i}]: valueUSD must be > 0`); if (!['signed', 'potential'].includes(c.status)) err(`${T}.contracts.items[${i}]: status must be signed or potential`); checkUrl(c.url, `${T}.contracts.items[${i}]`); });
  (tab.companies || []).forEach((c, i) => { if (!c.id || !c.name) err(`${T}.companies[${i}]: id and name required`); if (c.background) checkUrl(c.background.url, `${T}.companies[${i}].background`); });
  (tab.dataPages || []).forEach((d, i) => checkUrl(d.url, `${T}.dataPages[${i}]`));

  summary.push(`${tab.id}: ${counted} counted / ${cov.length} listed`);
}
const ids = (data.tabs || []).map(t => t?.id);
TAB_IDS.forEach(id => { if (!ids.includes(id)) warn(`tab "${id}" is missing; its deep link (#${id}) will fall back to the first tab`); });

/* ---------- report ---------- */
warnings.forEach(w => console.warn('! ' + w));
if (errors.length) { errors.forEach(e => console.error('✗ ' + e)); console.error(`\n${errors.length} error(s). Nothing written.`); process.exit(1); }
console.log(`✓ Valid. Window ${start} → ${end}. ${summary.join(' · ')}`);
if (CHECK) process.exit(0);

/* ---------- write ---------- */
if (STAMP) writeFileSync(dataPath, JSON.stringify(data, null, 2) + '\n');
const html = readFileSync(htmlPath, 'utf8');
const re = /<!-- DASHBOARD_DATA:START -->[\s\S]*?<!-- DASHBOARD_DATA:END -->/;
if (!re.test(html)) { console.error('✗ DASHBOARD_DATA markers not found in ' + htmlPath); process.exit(1); }
const json = JSON.stringify(data, null, 2).replace(/</g, '\\u003c');
const block = `<!-- DASHBOARD_DATA:START -->\n<script type="application/json" id="dashboard-data">\n${json}\n</script>\n<!-- DASHBOARD_DATA:END -->`;
writeFileSync(htmlPath, html.replace(re, () => block)); /* function replacer: "$" in the data stays literal */
console.log(`✓ Embedded into ${htmlPath}${STAMP ? ` · lastUpdated ${data.meta.lastUpdated}` : ''}`);
