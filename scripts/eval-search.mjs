#!/usr/bin/env node
/**
 * search eval runner — golden set + recorded snapshots, no network, no API keys.
 *
 * usage:
 *   node scripts/eval-search.mjs                      # all cases
 *   node scripts/eval-search.mjs --id bn-fresh-01 -v  # one case, verbose
 *   node scripts/eval-search.mjs --min-recall 0.75    # CI gate (exit 1 on fail)
 *   node scripts/eval-search.mjs --json               # machine-readable report
 *   node scripts/eval-search.mjs --ranker snapshot    # score the recorded `out` list (no code changes)
 *
 * ranker resolution order:
 *   1) tests/search/harness.mjs — the real rankResults/classify sliced out of src/msaiEngine.js
 *   2) src/search/rank.js       (if the search module is ever split out)
 *   3) src/msaiEngine.js        (needs an `export { rankResults, classify }` at the end — it does not have one)
 *   4) a deterministic internal fallback so the harness still runs end-to-end
 */
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const ROOT = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '..');
const GOLDEN = path.join(ROOT, 'tests/search/golden.jsonl');
const SNAPS = path.join(ROOT, 'tests/search/snapshots');

const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf('--' + n); return i < 0 ? d : (argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : true); };
const ONLY = flag('id', null);
const VERBOSE = !!flag('verbose', false) || argv.includes('-v');
const AS_JSON = argv.includes('--json');
const MIN_RECALL = Number(flag('min-recall', 0)) || 0;
const RANKER_MODE = String(flag('ranker', 'auto'));   // auto | snapshot | fallback
const TOPK = Number(flag('top', 10));

/* ---------- ranker ---------- */
async function loadRanker() {
  // 1) the real functions, sliced out of the app closure and evaluated in a vm (tests/search/harness.mjs)
  try {
    const h = await import(url.pathToFileURL(path.join(ROOT, 'tests/search/harness.mjs')).href);
    const M = h.M || {};
    if (typeof M.rankResults === 'function' && typeof M.classify === 'function')
      return { rankResults: M.rankResults, classify: M.classify, canon: M.canon || basicCanon, source: 'src/msaiEngine.js (live)' };
  } catch (e) { if (VERBOSE) console.warn('  (harness: ' + e.message.split('\n')[0] + ')'); }
  for (const rel of ['src/search/rank.js', 'src/msaiEngine.js']) {
    const p = path.join(ROOT, rel);
    if (!fs.existsSync(p)) continue;
    try {
      const m = await import(url.pathToFileURL(p).href);
      if (typeof m.rankResults === 'function' && typeof m.classify === 'function')
        return { rankResults: m.rankResults, classify: m.classify, canon: m.canon || basicCanon, source: rel };
    } catch (e) {
      if (VERBOSE) console.warn(`  (could not import ${rel}: ${e.message.split('\n')[0]})`);
    }
  }
  return null;
}
const basicCanon = u => { try { const x = new URL(u); return (x.hostname.replace(/^www\./, '') + x.pathname.replace(/\/$/, '')).toLowerCase(); } catch { return String(u); } };
const basicClassify = () => ({ type: 'general', fresh: false, recency: '', half: 365, lookup: false, enum: false });
/* fallback: order snapshots by provider rank, dedupe by url — keeps the harness honest */
const fallbackRanker = {
  classify: basicClassify,
  canon: basicCanon,
  rankResults: (all, _q, _c, max) => {
    const seen = new Set(), out = [];
    for (const r of [...(all || [])].sort((a, b) => (+a.rank || 0) - (+b.rank || 0))) {
      if (!r || !r.url) continue;
      const k = basicCanon(r.url);
      if (seen.has(k)) continue;
      seen.add(k); out.push({ ...r, trust: 50, kind: 'web' });
      if (out.length >= (max || 10)) break;
    }
    return out;
  },
};

/* ---------- metrics helpers ---------- */
const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
const rootOf = u => { const h = host(u); const parts = h.split('.'); return parts.length > 2 ? parts.slice(-2).join('.') : h; };
const words = s => (String(s || '').toLowerCase().match(/[\p{L}\p{N}]+/gu) || []);
const shingles = (s, k = 5) => { const w = words(s); const set = new Set(); for (let i = 0; i + k <= w.length; i++) set.add(w.slice(i, i + k).join(' ')); return set; };
const jaccard = (a, b) => { if (!a.size || !b.size) return 0; const [s, l] = a.size < b.size ? [a, b] : [b, a]; let i = 0; for (const x of s) if (l.has(x)) i++; return i / (a.size + b.size - i); };
const pct = (arr, p) => { if (!arr.length) return 0; const a = [...arr].sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(a.length * p / 100))]; };
const rx = s => { try { return new RegExp(s, 'iu'); } catch { return null; } };

function evaluateCase(c, out) {
  const fails = [];
  const text = out.map(r => `${r.title || ''} ${r.text || ''}`).join(' ');
  const hosts = out.map(r => host(r.url));

  // recall: every required domain family must appear somewhere in top-K
  if (Array.isArray(c.must_include_domains) && c.must_include_domains.length) {
    const missing = c.must_include_domains.filter(d => !hosts.some(h => h === d || h.endsWith('.' + d)));
    if (missing.length === c.must_include_domains.length) fails.push('recall: none of ' + c.must_include_domains.join('|'));
    var recallScore = (c.must_include_domains.length - missing.length) / c.must_include_domains.length;
  } else recallScore = 1;

  let mrr = 0;
  if (Array.isArray(c.must_include_domains) && c.must_include_domains.length) {
    const i = out.findIndex(r => c.must_include_domains.some(d => { const h = host(r.url); return h === d || h.endsWith('.' + d); }));
    mrr = i >= 0 ? 1 / (i + 1) : 0;
  } else mrr = 1;

  for (const m of c.must_match || []) { const re = rx(m); if (re && !re.test(text)) fails.push('must_match: ' + m); }
  for (const m of c.no_match || []) { const re = rx(m); if (re && re.test(text)) fails.push('no_match: ' + m); }

  if (c.max_age_days) {
    const stale = out.filter(r => { const t = Date.parse(r.date || '') || r.ts; return t && (Date.now() - t) / 864e5 > c.max_age_days; });
    if (stale.length === out.length && out.length) fails.push(`all ${out.length} results older than ${c.max_age_days}d`);
  }
  if (c.min_distinct_roots) {
    const roots = new Set(out.map(r => rootOf(r.url)));
    if (roots.size < c.min_distinct_roots) fails.push(`diversity: ${roots.size} roots < ${c.min_distinct_roots}`);
  }

  // near-duplicate ratio inside the returned list
  const sh = out.map(r => shingles(`${r.title || ''} ${r.text || ''}`));
  let dups = 0;
  for (let i = 0; i < sh.length; i++) for (let j = i + 1; j < sh.length; j++) if (jaccard(sh[i], sh[j]) > 0.75) dups++;
  const dupRatio = sh.length > 1 ? dups / (sh.length * (sh.length - 1) / 2) : 0;

  return { id: c.id, ok: fails.length === 0, fails, recall: recallScore, mrr, dupRatio };
}

/* ---------- main ---------- */
if (!fs.existsSync(GOLDEN)) { console.error('missing tests/search/golden.jsonl'); process.exit(2); }
const cases = fs.readFileSync(GOLDEN, 'utf8').split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#')).map(l => {
  try { return JSON.parse(l); } catch (e) { console.error('bad jsonl line: ' + l.slice(0, 60)); return null; }
}).filter(Boolean).filter(c => !ONLY || c.id === ONLY);

let ranker = { ...fallbackRanker, source: 'fallback' };
if (RANKER_MODE !== 'snapshot') ranker = (await loadRanker()) || ranker;
if (!AS_JSON) console.log(`ranker: ${ranker.source}\ncases:  ${cases.length}${fs.existsSync(SNAPS) ? '' : '  (no snapshots yet — see tests/search/README.md)'}\n`);

const rows = [];
let skipped = 0;
for (const c of cases) {
  const sp = path.join(SNAPS, c.id + '.json');
  if (!fs.existsSync(sp)) { skipped++; if (VERBOSE) console.log(`  skip ${c.id} (no snapshot)`); continue; }
  const snap = JSON.parse(fs.readFileSync(sp, 'utf8'));
  const all = Array.isArray(snap) ? snap : (snap.all || snap.results || []);
  const q = (Array.isArray(snap) ? c.q : snap.q) || c.q;
  const recorded = !Array.isArray(snap) ? (snap.out || null) : null;   // what the app actually returned
  let cls; try { cls = ranker.classify(q); } catch { cls = basicClassify(); }
  const t0 = performance.now();
  let out = [];
  if (RANKER_MODE === 'snapshot' && Array.isArray(recorded)) {
    out = recorded;
  } else {
    try { out = ranker.rankResults(all, q, cls, c.max || TOPK) || []; } catch (e) { out = []; if (VERBOSE) console.log(`  rank error ${c.id}: ${e.message}`); }
  }
  const ms = performance.now() - t0;
  rows.push({ ...evaluateCase(c, out), ms });
}

if (!rows.length) {
  const msg = skipped ? `no snapshots found for ${skipped} case(s). Record them first — see tests/search/README.md` : 'nothing to run';
  if (AS_JSON) console.log(JSON.stringify({ ok: true, skipped, rows: [], note: msg }));
  else console.log('⚠  ' + msg);
  process.exit(0);
}

const avg = k => rows.reduce((a, r) => a + r[k], 0) / rows.length;
const report = {
  ranker: ranker.source,
  cases: rows.length,
  skipped,
  recall: +avg('recall').toFixed(3),
  mrr: +avg('mrr').toFixed(3),
  dup: +avg('dupRatio').toFixed(3),
  p50ms: Math.round(pct(rows.map(r => r.ms), 50)),
  p95ms: Math.round(pct(rows.map(r => r.ms), 95)),
  pass: rows.filter(r => r.ok).length + '/' + rows.length,
  failures: rows.filter(r => !r.ok).map(r => ({ id: r.id, fails: r.fails })),
};

if (AS_JSON) { console.log(JSON.stringify(report, null, 1)); }
else {
  console.table(rows.map(r => ({ id: r.id, ok: r.ok ? '✓' : '✗', recall: +r.recall.toFixed(2), mrr: +r.mrr.toFixed(2), dup: +r.dupRatio.toFixed(2), ms: Math.round(r.ms) })));
  console.log(`\nrecall@${TOPK} ${report.recall}   mrr ${report.mrr}   dup ${report.dup}   p50 ${report.p50ms}ms   p95 ${report.p95ms}ms   pass ${report.pass}`);
  if (report.failures.length) { console.log('\nfailures:'); for (const f of report.failures) console.log(`  ${f.id}: ${f.fails.join('; ')}`); }
}

if (MIN_RECALL && report.recall < MIN_RECALL) { console.error(`\n✗ recall ${report.recall} < min-recall ${MIN_RECALL}`); process.exit(1); }
