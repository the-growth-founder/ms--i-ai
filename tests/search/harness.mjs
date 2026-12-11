/**
 * Runs the pure search functions from src/msaiEngine.js inside Node.
 *
 * msaiEngine.js is one large `initMsAiApp()` closure, so nothing can be imported. We take the
 * source between the SEARCH PIPELINE marker and the first UI code, provide a stub environment
 * (any unknown global resolves to an inert callable), and export the functions under test.
 * App behaviour is untouched; this only exists so the ranking/selection/normalisation code can
 * be executed and asserted.
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import url from 'node:url';

const ROOT = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '../..');
const SRC = fs.readFileSync(path.join(ROOT, 'src/msaiEngine.js'), 'utf8');

/* Hand-picked section of src/msaiEngine.js: from the SEARCH PIPELINE marker to the point where the
   search pipeline ends and the discovery/Deep-Research planner begins. Found by markers, so the
   harness survives edits above and below it. */
const start = SRC.indexOf('/* ============ SEARCH PIPELINE ============ */');
if (start < 0) throw new Error('search pipeline marker not found');
const vitalStarts = ['function r8Budget(', 'function r8FinalExtras(', 'function r8Select(', 'const toks=',
  'function needsSearch(', 'function r8ClaimExtract(', 'function dedupeQueries(', 'function r8InjectScan('];
const stops = ['/* ============ memory', 'const TIERS=', 'PAGES.history=', 'const SHIFT'];
const vital = vitalStarts.map(m => SRC.indexOf(m, start) + m.length).filter(i => i > start);
const stop = stops.map(m => SRC.indexOf(m, start)).filter(i => i > start);
const end = Math.min(...(stop.length ? stop : [SRC.length]));
if (!vital.length || end <= Math.max(...vital)) throw new Error('slice markers moved');
const raw = SRC.slice(start, end);

// a handful of statements would collide with the prelude or re-run network/storage code
const COLLIDE = [/^const\s+SRCH_TTL\s*=.*$/m, /^const\s+SRCH_CACHE\s*=.*$/m, /^const\s+R5A_STAT\s*=.*$/m,
  /^const\s+R5F\s*=\{.*$/m, /^const\s+SRC_VOTE_STEP\s*=.*$/m, /^function\s+dom\s*\(.*$/m,
  /^function\s+parseDate\s*\(.*$/m, /^function\s+urlDate\s*\(.*$/m, /^const\s+QSTOP\s*=.*$/m,
  /^const\s+R8_L2\s*=.*$/m, /^let\s+r8L2T.*$/m, /^let\s+r8StatsT.*$/m,
  /^const\s+R8C=.*$/m];
// R8_ZW must stay: r8BnNorm closes over it, and it does not collide with anything
const slice = COLLIDE.reduce((acc, re) => acc.replace(re, ''), raw);

const EXPORTS = ['toks', 'r8BnNorm', 'r8BnStem', 'canon', 'classify', 'rankResults', 'r8Select', 'r8DupOf',
  'r8Confidence', 'r8DocToks', 'r8Budget', 'r8NeedSearch', 'needsSearch', 'r8SearchPolicy', 'r8ResearchKind',
  'r8KindQueries', 'r8KindStyle', 'r8ClaimExtract', 'r8VerifyClaims', 'r8Independent', 'r8SplitClaims',
  'r8ClaimKey', 'r8DimNeeds', 'r8FinalExtras', 'r8VerifyPrompt', 'normQuery', 'r5NargisKeep', 'trustOf', 'r5FarhanTrust',
  'r5NusratShingles', 'r5NusratGroups', 'r6RoksanaRoot', 'dedupeQueries', 'r8InjectScan', 'r8Fence', 'r8OffTopic', 'r8QueryToks', '__S'];

const prelude = `
const KEY='msai.app.v2';const DEF={settings:{}};var S={settings:{web:true,searchPolicy:'auto',maxSources:8,crawl:true,privateOnly:false,tools:[]},srcVotes:{},srcVotesCls:{},usage:{search:0},providers:[],logs:[]};
const save=()=>{};const log=()=>{};const toast=()=>{};let booted=true,useIDB=false;
var SRCH_CACHE=new Map();var R5A_STAT=new Map();var R5F={h:new Map(),dead:new Map(),win:6e4};
var R8C={h:new Map(),dead:new Map()};var COOL=new Map();var SRCH_TTL=6e5,SRCH_MAX=120,SEARCH_BUDGET=7,MAX_PLANNED_QUERIES=4;
var SRC_VOTE_STEP=5,SRC_VOTE_CAP=5;
function dom(u){try{return new URL(u).hostname.replace(/^www\\./,'')}catch{return ''}}
var parseDate=function(s){if(!s)return null;const t=Date.parse(s);return isNaN(t)?null:t};
function urlDate(u){const m=String(u).match(/\\/(20\\d\\d)[\\/-](0[1-9]|1[0-2])(?:[\\/-](0[1-9]|[12]\\d|3[01]))?[\\/-]/);return m?Date.UTC(+m[1],+m[2]-1,+(m[3]||15)):null}

var QSTOP=new Set('the and for with what who which when where how is are was were this that from about does did has have can will shall should into over under than then also এবং কি কী কে কত কতগুলো কয়টি থেকে পর্যন্ত বর্তমান আজ সালে সালের এর যে এই সেই আছে হয় করে করেন বাংলাদেশের'.split(/\\s+/));
`;
const tail = `\n;globalThis.__S=()=>S;globalThis.__M={};for (const n of ${JSON.stringify(EXPORTS)}) { try { globalThis.__M[n]=eval(n) } catch (e) {} }\n`;

// inert stand-in for every other global the slice mentions (provs, approvedOk, xf, idb, …)
const stub = new Proxy(function () {}, {
  get(t, k) { if (k === Symbol.toPrimitive) return () => 0; if (k === 'then') return undefined; return stub; },
  apply() { return stub; }, construct() { return stub; }, has() { return true; },
});
const sandbox = { console, URL, Set, Map, Math, Date, JSON, String, Number, Object, Array, RegExp, Boolean,
  isNaN, parseFloat, parseInt, performance, Promise, encodeURIComponent, decodeURIComponent,
  setTimeout, clearTimeout, setInterval: () => 0, clearInterval: () => {}, requestAnimationFrame: () => 0,
  localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
  navigator: { onLine: true, userAgent: 'node' }, location: { search: '' }, document: { hidden: false, addEventListener: () => {}, removeEventListener: () => {}, createElement: () => ({ style: {}, classList: { add() {}, remove() {}, toggle() {} } }), querySelector: () => null, querySelectorAll: () => [] },
  window: {}, addEventListener: () => {}, removeEventListener: () => {}, matchMedia: () => ({ matches: false, addEventListener: () => {} }),
  indexedDB: undefined, crypto: { randomUUID: () => '00000000-0000-4000-8000-000000000000' } };
const ctx = vm.createContext(sandbox);
const code = `with (__stub) { ${prelude} ${slice} ${tail} }`;
try {
  vm.runInContext(code, Object.assign(ctx, {}), { filename: 'msai-search.js' });
} catch (e) {
  // retry with the stub visible inside the with-block
  ctx.__stub = stub;
  vm.runInContext(`with (__stub) { ${prelude} ${slice} ${tail} }`, ctx, { filename: 'msai-search.js' });
}
export const M = ctx.__M || sandbox.__M;
export default M;
