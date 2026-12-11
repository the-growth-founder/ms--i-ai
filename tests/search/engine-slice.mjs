/**
 * Loads the real search pipeline out of src/msaiEngine.js into a Node vm.
 *
 * msaiEngine.js is a single `initMsAiApp()` closure, so nothing can be imported. This module
 * slices the search sections by marker and evaluates them with a small stub environment, so the
 * tests and the snapshot recorder exercise the shipping code
 * (searchFailover → searchOne → crawlTop → rankResults) instead of a hand-written copy.
 *
 * It runs only when a test or the recorder imports it — nothing here touches the app bundle.
 */
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';
import vm from 'node:vm';

const ROOT = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '../..');

function buildSource() {
  const SRC = fs.readFileSync(path.join(ROOT, 'src/msaiEngine.js'), 'utf8');

  /** a section between two markers (fails loudly if a marker disappears) */
  const section = (a, b) => {
    const i = SRC.indexOf(a);
    const j = b ? SRC.indexOf(b, i) : -1;
    if (i < 0) throw new Error('missing marker: ' + a);
    if (b && j < i) throw new Error('missing end marker: ' + b);
    return SRC.slice(i, b ? j : i + 4000);
  };
  /** a whole function, found by brace matching */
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
  /** classify() sits between the classification regexes and the FailSafe helpers */
  const classifyBlock = () => {
    const a = SRC.indexOf('const FRESH=');
    const k = SRC.indexOf('function classify(', a);
    let d = 0, j = SRC.indexOf('{', k);
    for (; j < SRC.length; j++) {
      const c = SRC[j];
      if (c === '{') d++;
      else if (c === '}') { d--; if (!d) { j++; break; } }
    }
    return SRC.slice(a, j) + ';';
  };

  return [
    section('function nbHostClass(', 'const nbBaseKey='),     // url safety
    section('async function xf(', 'const authH='),            // fetch with timeout
    section('async function okj(', 'const trimBase='),        // http → json + errors
    'const trimBase=b=>(b||\'\').replace(/\\/+$/,\'\');',
    'const safeUrl=u=>/^https?:\\/\\//i.test(String(u||\'\'))?u:\'\';',
    section('const rows=a=>(Array.isArray', 'async function searchOne('),   // rows/sstr
    classifyBlock(),                                          // FRESH/HISTQ/CURQ/… + classify()
    fn('r5NargisQ'), fn('r6TareqCaps'), fn('r6TareqSan'), fn('r6ShabnamLone'),
    fn('r5FoLive'), fn('r5FoNote'), fn('r5FoOk'), fn('r5FoBest'),
    fn('srchCacheKey'), fn('srchCacheGet'), fn('srchCacheSet'),
    fn('r5AnikaOff'), fn('normQuery'),
    section('const R5A_CAP=', '/* search router helpers'),    // provider capabilities/order
    section('const SRCH_TTL=', '/* ================= r9 Source Intelligence'),          // router, caches, r8 layer, needsSearch
    fn('cleanPageText'), fn('pickText'),                      // page-text cleaner (JUNK_RE is in the router block)
    section('/* ================= r9 Source Intelligence', '/* ================= r8 Deep Research'),
    fn('r8ReadAny'), fn('crawlTop'), fn('r8CrawlList'), fn('r8IsPdf'),
    fn('searchOne'), fn('searchFailover'), fn('rankResults'),
  ].join('\n\n');
}

const PRELUDE = (crawl) => `
const KEY='msai.app.v2';
const S={settings:{web:true,searchPolicy:'auto',maxSources:10,crawl:${crawl},privateOnly:false},providers:[],srcVotes:{},srcVotesCls:{},usage:{search:0},srchStats:{}};
const save=()=>{};const log=(m)=>console.log('  log:',String(m).slice(0,160));const toast=()=>{};
const approvedOk=p=>!S.settings.privateOnly||p.approved===true;
const dom=u=>{try{return new URL(u).hostname.replace(/^www\\./,'')}catch{return ''}};
const provs=k=>k==='search'?S.providers.filter(p=>p.type==='search'):k==='crawl'?S.providers.filter(p=>p.type==='crawl'):[];
var useIDB=false;var pdfjs=null,pdfjsP=null;var COOL=new Map();
// optional helpers classify() probes for; undefined here means "not available", which the code already handles
var r7SultanaImplicit, r6ShabnamLone;   // classify() calls these directly
var NBR=null,NBF=[];const nbHas=m=>false;   // no native shell in Node: the app's own web fallback
`;

/**
 * @param {{crawl?: boolean}} [opts]
 * @returns {{X: object, sandbox: object, ctx: object}} X exposes S, classify, searchOne,
 *          searchFailover, crawlTop, r8ReadAny and rankResults from the real engine.
 */
export function loadEngine(opts = {}) {
  const crawl = opts.crawl !== false;
  const sandbox = {
    console, URL, URLSearchParams, Set, Map, Math, Date, JSON, String, Number, Object, Array, RegExp,
    Boolean, isNaN, parseFloat, parseInt, performance, Promise, AbortController, DOMException,
    encodeURIComponent, decodeURIComponent, fetch, setTimeout, clearTimeout, TextDecoder, Uint8Array, AbortSignal,
    setInterval: () => 0, clearInterval: () => {},
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    navigator: { onLine: true }, location: { search: '' }, window: {},
    document: { hidden: false, addEventListener: () => {}, removeEventListener: () => {}, querySelector: () => null,
      querySelectorAll: () => [], createElement: () => ({ style: {}, classList: { add() {}, remove() {} } }), body: { appendChild: () => {} } },
    addEventListener: () => {}, removeEventListener: () => {}, matchMedia: () => ({ matches: false, addEventListener: () => {} }),
    indexedDB: undefined, crypto: { randomUUID: () => '00000000-0000-4000-8000-000000000000' }, requestAnimationFrame: () => 0,
  };
  const ctx = vm.createContext(sandbox);
  const code = `${PRELUDE(crawl)}\n${buildSource()}\n;globalThis.__X={S,classify,searchOne,searchFailover,crawlTop,r8ReadAny,rankResults,r9Plan,r9KindOf,r9Classify,r9Reliability,r9Independence,r9Evidence,r9Verify,r9Conflicts,r9CiteMap,r9Coverage,r9Audit,r9Prompt,r9Root,r9Nums,r9SourceGap,r9FinalExtras,r9NeedPick};`
    // the PDF extractor needs import.meta (browser-only) and the harness only crawls HTML
    .replace(/mod\.GlobalWorkerOptions[^;]*;/g, '');
  if (process.env.MSAI_DEBUG) fs.writeFileSync('/tmp/slice-out.js', code);
  vm.runInContext(code, ctx, { filename: 'msai-search-slice.js' });
  const X = ctx.__X;
  for (const need of ['searchFailover', 'searchOne', 'rankResults', 'classify'])
    if (typeof X[need] !== 'function') throw new Error('engine slice is missing ' + need);
  return { X, sandbox, ctx };
}

export default loadEngine;
