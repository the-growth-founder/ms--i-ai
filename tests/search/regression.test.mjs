/**
 * Regression tests for Search, Deep Research, Citation Auditing, and Model Routing fixes
 * in src/msaiEngine.js.
 *
 * Run: node tests/search/regression.test.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';
import vm from 'node:vm';
import { loadEngine } from './engine-slice.mjs';

let pass = 0, fail = 0; const fails = [];
const ok = (name, cond, extra) => { if (cond) pass++; else { fail++; fails.push(name + (extra ? ' → ' + extra : '')); } };

const ROOT = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '../..');
const SRC = fs.readFileSync(path.join(ROOT, 'src/msaiEngine.js'), 'utf8');

const fn = (name) => {
  let i = SRC.indexOf('async function ' + name + '(');
  if (i < 0) i = SRC.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('missing function: ' + name);
  let j = SRC.indexOf('{', i), d = 0;
  for (; j < SRC.length; j++) {
    const c = SRC[j];
    if (c === '{') d++;
    else if (c === '}') { d--; if (!d) return SRC.slice(i, j + 1); }
  }
  throw new Error('unbalanced function: ' + name);
};

/* ---------- 1. Search pipeline & R8_QVOL / r9KindOf / r9Audit fixes ---------- */
{
  const { X } = loadEngine({ crawl: false });

  // R8_QVOL previously contained literal 0x08 backspace chars instead of \b
  const sliceSrc = SRC.slice(SRC.indexOf('const R8_QVOL='), SRC.indexOf('function dedupeQueries('));
  ok('R8_QVOL: no literal backspace bytes remain', !sliceSrc.includes('\x08'));

  // r9KindOf SQL regex previously had \\bsql\\b
  ok('r9KindOf: detects sql query as technical', X.r9KindOf('sql join optimization') === 'technical');

  // r9Audit preserves valid citations on full:true sources (previously wiped when am.sources omitted .text)
  const fullSrcs = [
    { title: 'BB MPS', url: 'https://www.bb.org.bd/en/mps', trust: 95, kind: 'Official', full: true, text: 'The policy repo rate remains unchanged at 10.00 percent in December 2026.' },
    { title: 'Star', url: 'https://www.thedailystar.net/a', trust: 80, kind: 'News', full: true, text: 'Inflation eased to 7.2 percent in November.' },
  ];
  const au = X.r9Audit('The repo rate is 10.00 percent [1] and inflation eased to 7.2 percent [2].', fullSrcs);
  ok('r9Audit: preserves valid [1] and [2] citations', /\[1\]/.test(au.text) && /\[2\]/.test(au.text) && au.dropped.length === 0, JSON.stringify(au));

  // Verify the send() audit line in src/msaiEngine.js no longer has au.map.map.filter or passes am.sources without text
  ok('send(): au.map.filter fixed (no au.map.map.filter)', !SRC.includes('au.map.map.filter'));
  ok('send(): passes full text to r9Audit', SRC.includes('r9Audit(am.content,auditSrc)'));
}

/* ---------- 2. r8QKey preserves site: queries; r5MahinPick crawls Exa-length snippets; drPlan, drRenumber, routeTier ---------- */
{
  const sandbox = {
    console, URL, Set, Map, Math, Date, JSON, String, Number, Object, Array, RegExp, Boolean,
    Promise, AbortController, DOMException, setTimeout, clearTimeout,
  };
  const ctx = vm.createContext(sandbox);
  const prelude = `
  const S={settings:{web:true,deep:false,tier:'fast'},tiers:{ultra:'u1',fast:'f1',mini:'m1'},providers:[
    {id:'p1',type:'model',enabled:true,models:['gpt-4o','gpt-4o-mini','gpt-4.1']}
  ]};
  const TIER_KEYS=['ultra','fast','mini'];
  const ownOk=(t)=>t==='ultra'||t==='fast'||t==='mini';
  const tierOrder=(t)=>ownOk(t)?[{p:{id:'p1'},m:'m'}]:[];
  const allSkills=()=>[];const stageSkills=()=>[];const pickSkills=()=>[];const skillText=()=>'';const BUILTIN=[];
  const today=()=>'2026-12-12';
  const approvedOk=()=>true;
  const provs=()=>[];
  const classify=(q)=>({bd:/bangladesh|বাংলাদেশ|ঢাকা|dhaka/i.test(q),fresh:/latest|today|2026/i.test(q),type:/policy|rate|fed/i.test(q)?'official':'general'});
  const r9Plan=(q,c)=>({kind:'political',need:['official','primary'],weight:{authority:.4,primary:.4,evidence:.2},plan:['official']});
  const r8ResearchKind=()=>'general';
  const r5DPGuide=()=>'';const r6AnwarGuide=()=>'';const r5DPPost=()=>{};const r6AnwarPost=()=>{};
  const jsonOf=(t)=>JSON.parse(t);
  const toks=s=>String(s||'').toLowerCase().split(/\\W+/).filter(w=>w.length>2);
  const QSTOP=new Set(['the','and','for','with']);
  let lastPlanPrompt='';
  const ask=async(tier,sys,u)=>{lastPlanPrompt=u;return {text:JSON.stringify({title:'Test',goal:'Test',dims:[{title:'Policy overview',queries:['central bank policy rate']}]})}};
  `;
  const r8VolSlice = SRC.slice(SRC.indexOf('const R8_QVOL='), SRC.indexOf('const FILLER_RE='));
  const r5MahinSlice = SRC.slice(SRC.indexOf('const R5M_SKIP_HOST='), SRC.indexOf('async function r5MahinRead('));
  const drPlanSlice = SRC.slice(SRC.indexOf('async function drPlan('), SRC.indexOf('/* clean source text:'));
  const drRenumberSlice = SRC.slice(SRC.indexOf('function drRenumber('), SRC.indexOf('const CONCL_MARK='));
  const routeSlice = SRC.slice(SRC.indexOf('const ROUTE_CODE_RE='), SRC.indexOf('const VOICE_GOOD='));
  const code = [
    prelude,
    fn('normQuery'),
    r8VolSlice,
    r5MahinSlice,
    drPlanSlice,
    drRenumberSlice,
    routeSlice,
    'globalThis.__R = { dedupeQueries, r5MahinPick, drPlan, drRenumber, routeTier, setOwnOk: f => { ownOk = f; }, getOwnOk: () => ownOk };'
  ].join('\n\n');

  // allow ownOk reassignment
  const patched = code.replace('const ownOk=', 'let ownOk=');
  vm.runInContext(patched, ctx, { filename: 'regression-slice.js' });
  const R = ctx.__R;

  // dedupeQueries with fixed R8_QVOL
  const dq = R.dedupeQueries(['bb repo rate', 'bb repo rate 2026 today latest']);
  ok('dedupeQueries: collapses year/today/latest duplicate', dq.length === 1, JSON.stringify(dq));

  // r5MahinPick includes 2000-char Exa highlight snippet (full:false) while preferring shorter ones
  const picks = R.r5MahinPick([
    { url: 'https://example.com/long-exa', title: 'Exa hit', text: 'a'.repeat(2100), full: false, trust: 80 },
    { url: 'https://example.com/short-snip', title: 'Short hit', text: 'short snippet...', full: false, trust: 75 },
  ], { standalone: 'test', entities: [] }, 5);
  ok('r5MahinPick: includes 2100-char non-full result and prioritizes shorter snippet',
    picks.length === 2 && picks[0].url.endsWith('short-snip'), JSON.stringify(picks.map(p => p.url)));

  // drPlan: non-BD query must NOT get site:gov.bd injected
  const usJob = { q: 'US Federal Reserve monetary policy 2026', history: '', evTier: 'fast' };
  await R.drPlan(usJob, new AbortController().signal);
  const usQueries = usJob.plan.dims.flatMap(d => d.queries);
  ok('drPlan: non-BD query does not inject site:gov.bd', !usQueries.some(q => /site:gov\.bd/.test(q)), JSON.stringify(usQueries));

  // drPlan: BD query DOES get site:gov.bd
  const bdJob = { q: 'Bangladesh Bank monetary policy 2026', history: '', evTier: 'fast' };
  await R.drPlan(bdJob, new AbortController().signal);
  const bdQueries = bdJob.plan.dims.flatMap(d => d.queries);
  ok('drPlan: BD query still injects site:gov.bd', bdQueries.some(q => /site:gov\.bd/.test(q)), JSON.stringify(bdQueries));

  // drRenumber preserves full:true
  const ren = R.drRenumber('The rate is 10% [S1].', [{ id: 1, title: 'MPS', url: 'https://bb.org.bd', ts: 1, trust: 95, kind: 'Official', full: true }]);
  ok('drRenumber: preserves full:true on sources', ren.sources.length === 1 && ren.sources[0].full === true, JSON.stringify(ren.sources));

  // routeTier: never returns tier:'auto', handles deep/vision/long context/manual
  ok('routeTier: auto + deep never returns tier "auto"', R.routeTier({ profile: 'auto', text: 'research', deep: true }).tier === 'ultra');
  ok('routeTier: auto + hasImg routes to ultra', R.routeTier({ profile: 'auto', text: 'what is in this photo', hasImg: true }).tier === 'ultra');
  ok('routeTier: auto + long history (>14k chars) upgrades simple prompt',
    R.routeTier({ profile: 'auto', text: 'summarize', histChars: 16000 }).tier === 'ultra');
  ok('routeTier: auto + short simple prompt picks mini',
    R.routeTier({ profile: 'auto', text: 'hello there', histChars: 0 }).tier === 'mini');
  ok('routeTier: manual mini stays mini', R.routeTier({ profile: 'mini', text: 'write sql architecture', histChars: 20000 }).tier === 'mini');
  R.setOwnOk(t => t === 'fast');
  ok('routeTier: auto falls back to available tier when ultra/mini missing',
    R.routeTier({ profile: 'auto', text: 'hi', hasImg: true }).tier === 'fast');
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fails.length) { console.log(fails.map(f => '  ✗ ' + f).join('\n')); process.exit(1); }
