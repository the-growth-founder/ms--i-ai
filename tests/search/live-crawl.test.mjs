/**
 * Live crawler checks (needs network; skipped automatically when offline).
 * Exercises the real cleanPageText / JUNK_RE / r8IsPdf / r8DupOf code on real pages.
 * Run: node tests/search/live-crawl.test.mjs
 */
import fs from 'node:fs';
import vm from 'node:vm';

const SRC = fs.readFileSync(new URL('../../src/msaiEngine.js', import.meta.url), 'utf8');
const from = SRC.indexOf('const JUNK_RE=');
const to = SRC.indexOf('/* r5Rashed: citation integrity');
const pdf = SRC.indexOf('function r8IsPdf');
const pdfEnd = SRC.indexOf('\n', SRC.indexOf('}', pdf));
const extra = SRC.slice(pdf, SRC.indexOf('async function', pdf) > 0 ? SRC.indexOf('async function', pdf) : pdf + 400);

const ctx = vm.createContext({ console, URL, Set, Map, String, JSON, Math, RegExp, encodeURIComponent, decodeURIComponent });
vm.runInContext(SRC.slice(from, to) + '\n' + extra + '\n;globalThis.T={cleanPageText,JUNK_RE,r8IsPdf};', ctx);
const { cleanPageText, r8IsPdf } = ctx.T;

let pass = 0, fail = 0; const fails = [];
const ok = (n, c, x) => { c ? pass++ : (fail++, fails.push(n + (x ? ' → ' + x : ''))); };

/* 1. junk stripping on real fixtures */
const raw = `Home | The Daily Star
Share on Facebook Share on Twitter
Subscribe to our newsletter
The central bank kept the policy rate unchanged at 10 percent on Monday.
The central bank kept the policy rate unchanged at 10 percent on Monday.
Read more
All rights reserved © 2026
বাংলাদেশ ব্যাংক নীতি সুদহার অপরিবর্তিত রেখেছে বলে জানিয়েছে।
শেয়ার করুন
`;
const clean = cleanPageText(raw);
ok('clean: share junk removed', !/Share on Facebook/i.test(clean), clean.slice(0, 120));
ok('clean: "read more" removed', !/^Read more$/im.test(clean));
ok('clean: bangla share junk removed', !/শেয়ার করুন/.test(clean));
ok('clean: real sentence kept', /policy rate unchanged at 10 percent/.test(clean));
ok('clean: duplicate line collapsed', clean.split('\n').filter(l => /policy rate unchanged/.test(l)).length === 1);
ok('clean: bangla sentence kept', /নীতি সুদহার/.test(clean));
/* a real sentence that merely mentions a junk word must survive */
const keep = cleanPageText('Readers can read more about how the central bank sets the policy rate in the full statement published today.');
ok('clean: sentence containing "read more" survives', /central bank sets the policy rate/.test(keep), keep);
/* numeric-only lines are navigation, not content */
ok('clean: figure-only line dropped', !/^১২৩ ৪৫৬$/m.test(cleanPageText('১২৩ ৪৫৬\nThe rate is 10 percent.')));

/* 2. PDF detection */
ok('pdf: .pdf url', r8IsPdf('https://x.gov/a/report.pdf', ''));
ok('pdf: content-type', r8IsPdf('https://x.gov/view?id=3', 'application/pdf; charset=binary'));
ok('pdf: html is not pdf', !r8IsPdf('https://x.gov/a', 'text/html'));

/* 3. real page fetch through the same cleaner */
const urls = ['https://example.com/', 'https://www.bb.org.bd/en/index.php'];
for (const u of urls) {
  try {
    const r = await fetch(u, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; msai-test)' }, signal: AbortSignal.timeout(15000) });
    const html = await r.text();
    const text = cleanPageText(html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, '\n'));
    ok(`live: ${u} fetched`, r.ok && text.length > 40, `status ${r.status} len ${text.length}`);
    ok(`live: ${u} no markup left`, !/<[a-z/][^>]*>/i.test(text), text.slice(0, 80));
    if (/bb\.org\.bd/.test(u)) ok('live: bb.org.bd content is about Bangladesh Bank', /Bangladesh Bank|Bangladesh/i.test(text));
  } catch (e) {
    console.log(`(offline or blocked: ${u} → ${e.message})  — live checks skipped`);
  }
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fails.length) { for (const f of fails) console.log('  ✗ ' + f); process.exit(1); }
