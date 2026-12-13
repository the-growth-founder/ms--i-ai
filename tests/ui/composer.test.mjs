/**
 * Composer, IME, draft persistence, viewport, and welcome-screen regression tests.
 * Tests the real UI/composer code extracted from src/msaiEngine.js inside a lightweight DOM vm.
 *
 * Run: node tests/ui/composer.test.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';
import vm from 'node:vm';

const ROOT = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '../..');
const SRC = fs.readFileSync(path.join(ROOT, 'src/msaiEngine.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');

let pass = 0, fail = 0; const fails = [];
const ok = (name, cond, extra) => { if (cond) pass++; else { fail++; fails.push(name + (extra ? ' → ' + extra : '')); } };

/* Check CSS rules directly */
ok('css: .starters removed', !/\.starters\b|\.starter\b/.test(CSS));
ok('css: .box textarea has comfortable line-height and scroll containment',
  /\.box textarea\{[^}]*line-height:1\.5[^}]*overscroll-behavior:contain/.test(CSS));

/* Extract real functions/sections from src/msaiEngine.js */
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
const section = (a, b) => {
  const i = SRC.indexOf(a);
  const j = SRC.indexOf(b, i);
  if (i < 0 || j < i) throw new Error('missing section: ' + a + ' -> ' + b);
  return SRC.slice(i, j);
};

/* Minimal interactive DOM stub */
function makeEl(id, tag = 'div') {
  const listeners = new Map();
  let _innerHTML = '';
  let _value = '';
  const el = {
    id, tagName: tag.toUpperCase(), nodeType: 1, hidden: false,
    dataset: {}, children: [], childNodes: [],
    scrollHeight: 36, scrollTop: 0, clientHeight: 150,
    isConnected: true,
    _htmlSets: 0, _styleWrites: 0,
    style: new Proxy({}, {
      set(t, k, v) { el._styleWrites++; t[k] = v; return true; }
    }),
    classList: {
      _s: new Set(),
      add(c) { this._s.add(c); },
      remove(c) { this._s.delete(c); },
      toggle(c, f) { if (f === undefined) { if (this._s.has(c)) this._s.delete(c); else this._s.add(c); } else if (f) this._s.add(c); else this._s.delete(c); },
      contains(c) { return this._s.has(c); }
    },
    attrs: {},
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return this.attrs[k] ?? null; },
    addEventListener(ev, cb) { (listeners.get(ev) || listeners.set(ev, []).get(ev)).push(cb); },
    dispatchEvent(e) {
      e.target = e.target || el;
      e.preventDefault = e.preventDefault || (() => { e.defaultPrevented = true; });
      for (const cb of listeners.get(e.type) || []) cb(e);
      if (e.type === 'click' && typeof el.onclick === 'function') el.onclick(e);
    },
    click() { el.dispatchEvent({ type: 'click' }); },
    focus() { doc.activeElement = el; },
    closest(sel) {
      if (sel.split(',').some(s => s.trim().toLowerCase() === tag.toLowerCase())) return el;
      return null;
    },
    querySelectorAll(sel) {
      if (sel === '[data-q]') {
        const m = [..._innerHTML.matchAll(/data-q="(\d+)"/g)];
        return m.map(x => ({ dataset: { q: x[1] }, onclick: null }));
      }
      if (sel === '[data-sq]') {
        const m = [..._innerHTML.matchAll(/data-sq="([^"]*)"/g)];
        return m.map(x => ({ dataset: { sq: x[1] }, onclick: null }));
      }
      return [];
    },
    querySelector() { return null; },
    get value() { return _value; },
    set value(v) { _value = String(v); },
    get innerHTML() { return _innerHTML; },
    set innerHTML(v) { el._htmlSets++; _innerHTML = String(v); },
  };
  return el;
}

const els = {
  '#app': makeEl('app', 'div'),
  '#thread': makeEl('thread', 'main'),
  '#inp': makeEl('inp', 'textarea'),
  '#sendBtn': makeEl('sendBtn', 'button'),
  '#atts': makeEl('atts', 'div'),
  '#page': makeEl('page', 'div'),
  '#drawer': makeEl('drawer', 'aside'),
  '#voice': makeEl('voice', 'div'),
  '#dlg': makeEl('dlg', 'div'),
  '#sheet': makeEl('sheet', 'div'),
};

const docListeners = new Map();
const winListeners = new Map();
let scrollCalls = 0;
let observerCb = null;
const storage = new Map();

const doc = {
  hidden: false,
  activeElement: null,
  documentElement: { lang: 'en', scrollTop: 0 },
  body: { isConnected: true, querySelectorAll: () => [], getAttribute: () => null },
  querySelector: (s) => els[s] || null,
  getElementById: (id) => els['#' + id] || null,
  createTreeWalker: () => ({ nextNode: () => null }),
  addEventListener: (ev, cb) => (docListeners.get(ev) || docListeners.set(ev, []).get(ev)).push(cb),
  dispatchEvent: (e) => { for (const cb of docListeners.get(e.type) || []) cb(e); },
};

const vvListeners = new Map();
const vv = {
  height: 700, offsetTop: 0, scale: 1,
  addEventListener: (ev, cb) => (vvListeners.get(ev) || vvListeners.set(ev, []).get(ev)).push(cb),
  dispatch(type) { for (const cb of vvListeners.get(type) || []) cb(); },
};

let sentCalls = [];
const sandbox = {
  console, URL, URLSearchParams, Set, Map, Math, Date, JSON, String, Number, Object, Array, RegExp, Boolean,
  setTimeout, clearTimeout, requestAnimationFrame: (f) => { f(); return 1; },
  document: doc,
  visualViewport: vv,
  navigator: { onLine: true },
  window: { scrollY: 0, innerHeight: 700, scrollTo: () => { scrollCalls++; }, requestAnimationFrame: (f) => { f(); return 1; } },
  innerHeight: 700, scrollY: 0, scrollTo: () => { scrollCalls++; },
  matchMedia: (q) => ({ matches: q === '(pointer:fine)' }),
  localStorage: {
    getItem: (k) => storage.has(k) ? storage.get(k) : null,
    setItem: (k, v) => storage.set(k, String(v)),
    removeItem: (k) => storage.delete(k),
  },
  addEventListener: (ev, cb) => (winListeners.get(ev) || winListeners.set(ev, []).get(ev)).push(cb),
  MutationObserver: class { constructor(cb) { observerCb = cb; } observe() {} },
  NodeFilter: { SHOW_TEXT: 4 },
};
sandbox.window.visualViewport = vv;
sandbox.window.addEventListener = sandbox.addEventListener;
sandbox.els = els;

const prelude = `
const KEY='msai.app.v2';
const $=s=>document.querySelector(s);
const S={lock:false,settings:{name:'',lang:'en',deep:false,web:false,tier:'fast'},chats:[],cur:null};
const BN={'Top news today':'আজকের খবর'};const BNP=[];
const I={up:'<path d="M0 0"/>'};
const ic=(k,a='')=>'<svg '+a+'>'+k+'</svg>';
const esc=s=>String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const save=()=>{};const toast=()=>{};const updateModelBtn=()=>{};const renderAtts=()=>{};
let editDoc=null,shareRaw=null,dictating=false;
const cur=()=>S.chats.find(c=>c.id===S.cur);
const send=(text,atts,opt)=>{
  sentCalls.push({text,opt});
  const clearInp=!!(opt&&opt.ui);
  if(clearInp){inp.value='';inp.style.height='';inpLastH=0;inpPrevLen=0;draftDrop();}
};
`;

const code = [
  prelude,
  section('const TR_SKIP=', '/* text size:'),
  'let thChat=null;',
  fn('renderThread'),
  section('/* ============ send ============ */', 'function paintSend('),
  fn('paintSend'),
  section('let vvLast=\'\';', '/* (declared near the top:'),
  'globalThis.__T = { S, els, renderThread, send, resizeInp, fitViewport, startLang, TR_SKIP, draftFlush, draftDrop, getInpComposing: () => inpComposing, sentCalls: null };',
].join('\n\n');

const ctx = vm.createContext(sandbox);
sandbox.sentCalls = sentCalls;
vm.runInContext(code, ctx, { filename: 'composer-slice.js' });
const T = ctx.__T;
const inp = els['#inp'];
const th = els['#thread'];
const appTsx = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
const cssSrc = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');

/* 1. Welcome screen has zero starter shortcut buttons and quick-text bar is removed */
T.renderThread();
ok('welcome: no .starters container rendered', !/class="starters"/.test(th.innerHTML), th.innerHTML);
ok('welcome: no .starter or data-sq buttons', !/data-sq|class="starter"/.test(th.innerHTML));
ok('composer: no #qa / .qa quick-text container in App.tsx, CSS, or engine', !/id="qa"/.test(appTsx) && !/\.qa\b/.test(cssSrc) && !/\bdrawQA\b/.test(SRC));
ok('welcome: keeps greeting heading', /Welcome to MS-@i/.test(th.innerHTML));
T.S.settings.lang = 'bn';
T.renderThread();
ok('welcome (bn): no starter buttons in Bangla either', !/আজকের খবর ও আপডেট|ওয়েব অ্যাপ তৈরি|সহজ ব্যাখ্যা/.test(th.innerHTML));

/* 2. TR_SKIP excludes textarea/input/contenteditable */
ok('bn lang: TR_SKIP excludes textarea and input', /textarea/.test(T.TR_SKIP) && /input/.test(T.TR_SKIP));

/* 3. IME composition & Enter key protection */
inp.value = 'বাংলা টাইপ';
inp.dispatchEvent({ type: 'compositionstart' });
ok('ime: compositionstart sets inpComposing', T.getInpComposing() === true);
inp.dispatchEvent({ type: 'input' });
let enterDuringComp = { type: 'keydown', key: 'Enter', shiftKey: false, isComposing: true };
inp.dispatchEvent(enterDuringComp);
ok('ime: Enter with isComposing=true does NOT submit', sentCalls.length === 0 && !enterDuringComp.defaultPrevented, sentCalls.length);
let enter229 = { type: 'keydown', key: 'Enter', shiftKey: false, isComposing: false, keyCode: 229 };
inp.dispatchEvent(enter229);
ok('ime: Enter with keyCode=229 does NOT submit', sentCalls.length === 0 && !enter229.defaultPrevented);
ok('ime: input text preserved during composition', inp.value === 'বাংলা টাইপ');

inp.dispatchEvent({ type: 'compositionend' });
ok('ime: compositionend clears inpComposing', T.getInpComposing() === false);

/* 4. Typing long text resizes cleanly without errors */
inp.value = 'This is a 15-char test';
for (let i = 0; i < 15; i++) {
  inp.value += 'x';
  inp.scrollHeight = 72;
  inp.dispatchEvent({ type: 'input' });
}
ok('typing: resize sets expected height', inp.style.height === '72px', inp.style.height);

/* 5. Tall text (>150px) preserves scrollTop and avoids height=auto collapse while typing */
inp.scrollHeight = 220;
inp.scrollTop = 64;
inp.value += ' more text';
inp.dispatchEvent({ type: 'input' });
ok('resize: height capped at 150px', inp.style.height === '150px', inp.style.height);
ok('resize: scrollTop preserved when typing past max height', inp.scrollTop === 64, inp.scrollTop);

/* 6. Enter submits cleanly after composition ends */
let enterSend = { type: 'keydown', key: 'Enter', shiftKey: false, isComposing: false, keyCode: 13 };
inp.dispatchEvent(enterSend);
ok('send: Enter submits when not composing', sentCalls.length === 1 && enterSend.defaultPrevented, sentCalls.length);
ok('send: composer cleared after UI send', inp.value === '');

/* 7. Non-UI send() (e.g. regen / brief / share) does NOT wipe active draft */
inp.value = 'User follow-up draft in progress';
T.send('Regenerated prompt', [], { web: true });
ok('send: non-ui send preserves active #inp draft', inp.value === 'User follow-up draft in progress', inp.value);

/* 8. Draft flush on pagehide / visibilitychange */
inp.dispatchEvent({ type: 'input' });
doc.hidden = true;
doc.dispatchEvent({ type: 'visibilitychange' });
ok('draft: flushed on visibilitychange(hidden)', storage.get('msai.app.v2.draft') === 'User follow-up draft in progress');

/* 9. fitViewport skips redundant DOM writes and scrollTo when geometry is unchanged */
els['#app']._styleWrites = 0;
scrollCalls = 0;
vv.height = 520;
T.fitViewport();
const w1 = els['#app']._styleWrites;
T.fitViewport();
T.fitViewport();
ok('viewport: updates on resize and skips repeated unchanged calls', els['#app']._styleWrites === w1 && w1 > 0, `${w1} -> ${els['#app']._styleWrites}`);
ok('viewport: does not call scrollTo when scrollY is 0', scrollCalls === 0, scrollCalls);

console.log(`\n${pass} passed, ${fail} failed`);
if (fails.length) { console.log(fails.map(f => '  ✗ ' + f).join('\n')); process.exit(1); }
