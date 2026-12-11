#!/usr/bin/env node
/**
 * Records real search snapshots for tests/search/golden.jsonl.
 *
 * Every result comes from a live search API — nothing is invented. The recording runs the app's
 * own functions (searchFailover → searchOne → crawlTop → rankResults) through
 * tests/search/engine-slice.mjs, so the goldens measure the pipeline that actually ships.
 *
 * usage:
 *   MSAI_SEARCH_KEY=... node scripts/record-search.mjs              # all cases without a snapshot
 *   MSAI_SEARCH_KEY=... node scripts/record-search.mjs --id X --force
 *   MSAI_SEARCH_KEY=... MSAI_SEARCH_PROVIDER=tavily node scripts/record-search.mjs
 *   MSAI_SEARCH_KEY=... MSAI_CRAWL=0 node scripts/record-search.mjs  # skip full-page reads
 *
 * env: MSAI_SEARCH_PROVIDER (serper|tavily|brave|exa), MSAI_SEARCH_KEY, MSAI_CRAWL=0
 */
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';
import { loadEngine } from '../tests/search/engine-slice.mjs';

const ROOT = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf('--' + n); return i < 0 ? d : (argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : true); };
const ONLY = flag('id', null), FORCE = argv.includes('--force');
const KEY = process.env.MSAI_SEARCH_KEY || '';
const PROV = String(process.env.MSAI_SEARCH_PROVIDER || 'serper').toLowerCase();
const CRAWL = process.env.MSAI_CRAWL !== '0';
if (!KEY) { console.error('Set MSAI_SEARCH_KEY (your own key — it is used in memory and never written to disk).'); process.exit(2); }

const { X } = loadEngine({ crawl: CRAWL });
const S = X.S;

/* ---------- 2. provider config (mirrors the app's own field formats) ---------- */
const BASE = { tavily: 'https://api.tavily.com', serper: 'https://google.serper.dev', brave: 'https://api.search.brave.com/res/v1', exa: 'https://api.exa.ai' };
const provider = { id: 'rec', name: PROV, type: 'search', format: PROV, key: KEY, base: BASE[PROV] || '', enabled: true };
if (!BASE[PROV]) { console.error('unknown provider ' + PROV); process.exit(2); }
const crawlProv = CRAWL ? [{ id: 'crawl0', name: 'Jina Reader', type: 'crawl', format: 'jina', key: '', base: 'https://r.jina.ai', enabled: true }] : [];

/* ---------- 3. record ---------- */
const GOLDEN = path.join(ROOT, 'tests/search/golden.jsonl');
const SNAPS = path.join(ROOT, 'tests/search/snapshots');
fs.mkdirSync(SNAPS, { recursive: true });
const cases = fs.readFileSync(GOLDEN, 'utf8').split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#')).map(l => JSON.parse(l))
  .filter(c => !ONLY || c.id === ONLY);

for (const c of cases) {
  const outPath = path.join(SNAPS, c.id + '.json');
  if (fs.existsSync(outPath) && !FORCE) { console.log(`skip ${c.id} (exists; --force to re-record)`); continue; }
  process.stdout.write(`record ${c.id}  “${c.q.slice(0, 50)}”  … `);
  S.providers = [provider, ...crawlProv];
  S.settings.crawl = CRAWL;
  try {
    const cls = X.classify(c.q);
    const all = [];
    // two queries: the question itself and a freshness/authority variant, exactly like the planner does
    const queries = [c.q, c.q + (/[\u0980-\u09FF]/.test(c.q) ? ' সর্বশেষ' : ' latest')];
    for (const q of queries) {
      try {
        const rows = await X.searchFailover(q, cls, 10, undefined, [provider]);
        for (const r of rows) all.push({ ...r, prov: PROV });
      } catch (e) { console.log(`\n  search failed for “${q}”: ${e.message.slice(0, 120)}`); }
    }
    if (!all.length) { console.log('no results — snapshot not written'); continue; }
    // crawl first, exactly like the app: full pages rewrite the snippet text before ranking
    if (CRAWL) {
      try { await X.crawlTop(all, undefined, () => {}); } catch (e) { console.log('  crawl:', e.message.slice(0, 80)); }
    }
    const ranked = X.rankResults(all, c.q, cls, 10);
    // a snapshot with no real page text would silently weaken future evals
    const fullPages = all.filter((r) => r.full).length;
    const snap = {
      q: c.q, recorded: new Date().toISOString(), provider: PROV, crawl: CRAWL, fullPages,
      _note: 'Recorded from a live search. `all` is the merged provider output; `out` is what rankResults returned.',
      all: all.map(({ title, url, text, date, rank, prov, q }) => ({ title, url, text: String(text || '').slice(0, 900), date: date || '', rank, prov, q })),
      out: (ranked || []).map(({ title, url, trust, kind, score }) => ({ title, url, trust, kind, score: +(score || 0).toFixed(4) })),
    };
    fs.writeFileSync(outPath, JSON.stringify(snap, null, 1));
    console.log(`${all.length} results (${fullPages} full pages) → ${snap.out.length} ranked`);
  } catch (e) { console.log('failed: ' + e.message.slice(0, 140)); }
}
console.log('\nnext: node scripts/eval-search.mjs');
