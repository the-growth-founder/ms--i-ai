/**
 * Regression tests for Security Redaction, Context Budget Manager,
 * Model Capability Detection & Tiering in src/msaiEngine.js.
 *
 * Run: node tests/engine/reliability.test.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';
import vm from 'node:vm';

let pass = 0, fail = 0; const fails = [];
const ok = (name, cond, extra) => { if (cond) pass++; else { fail++; fails.push(name + (extra ? ' → ' + extra : '')); } };

const ROOT = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '../..');
const SRC = fs.readFileSync(path.join(ROOT, 'src/msaiEngine.js'), 'utf8');

const sliceBetween = (startMark, endMark) => {
  const a = SRC.indexOf(startMark);
  const b = SRC.indexOf(endMark, a);
  if (a < 0 || b < 0) throw new Error(`missing slice ${startMark} .. ${endMark}`);
  return SRC.slice(a, b);
};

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

/* ---------- 1. logClean secret redaction ---------- */
{
  const ctx = {
    S: { providers: [{ key: 'custom-secret-key-987654' }] },
  };
  const code = `
    ${sliceBetween('const LOG_REDACT=', 'const log=')}
    globalThis.__logClean = logClean;
  `;
  vm.runInNewContext(code, ctx);
  const lc = ctx.__logClean;
  ok('logClean redacts Bearer token', !lc('Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9').includes('eyJhbGci'));
  ok('logClean redacts tvly- key', !lc('Error with tvly-dev-abcdef1234567890').includes('tvly-dev-abcdef'));
  ok('logClean redacts gsk_ key', !lc('Invalid gsk_1234567890abcdef1234').includes('gsk_1234567890'));
  ok('logClean redacts query api_key', !lc('GET https://x.test/v1?api_key=secret999&q=hi').includes('secret999'));
  ok('logClean redacts literal provider key', !lc('Bad key: custom-secret-key-987654').includes('custom-secret-key-987654'));
}

/* ---------- 2. fitCtx long-turn overflow & newest-message preservation ---------- */
{
  const ctx = {};
  const code = `
    ${sliceBetween('const estTok=', 'const LLM_PAR=')}
    globalThis.__fitCtx = fitCtx;
    globalThis.__estMsgs = estMsgs;
  `;
  vm.runInNewContext(code, ctx);
  const msgs = [];
  for (let i = 0; i < 20; i++) {
    msgs.push({ role: i % 2 === 0 ? 'user' : 'assistant', content: `Turn ${i}: ` + 'x'.repeat(900) });
  }
  msgs.push({ role: 'user', content: 'CRITICAL_FINAL_QUESTION: summarize everything accurately.' });
  const fitted = ctx.__fitCtx('System prompt', msgs, 2000);
  const tokAfter = ctx.__estMsgs('System prompt', fitted);
  ok('fitCtx keeps total tokens within budget', tokAfter <= 2000, `got ${tokAfter}`);
  ok('fitCtx preserves newest user message intact', fitted.at(-1)?.content === 'CRITICAL_FINAL_QUESTION: summarize everything accurately.');
  ok('fitCtx drops oldest turns cleanly so first remaining is user', fitted.length < msgs.length && fitted[0].role === 'user');
}

/* ---------- 3. tierOf & priceOf 2026 model classification ---------- */
{
  const ctx = {};
  const code = `
    ${sliceBetween('const PRICE=[', 'const costRank=')}
    ${sliceBetween('const REASONING=', 'function routeTier(')}
    globalThis.__tierOf = tierOf;
    globalThis.__priceOf = priceOf;
  `;
  vm.runInNewContext(code, ctx);
  ok('tierOf classifies o4 as ultra', ctx.__tierOf('o4') === 'ultra');
  ok('tierOf classifies o4-mini as mini', ctx.__tierOf('o4-mini') === 'mini');
  ok('tierOf classifies qwen-max as ultra', ctx.__tierOf('qwen-max') === 'ultra');
  ok('tierOf classifies kimi-k2 as ultra', ctx.__tierOf('kimi-k2') === 'ultra');
  ok('tierOf classifies gpt-5-nano as mini', ctx.__tierOf('gpt-5-nano') === 'mini');
  ok('tierOf classifies gemini-2.5-flash as fast', ctx.__tierOf('gemini-2.5-flash') === 'fast');
  ok('priceOf resolves o4 pricing', Array.isArray(ctx.__priceOf('o4')) && ctx.__priceOf('o4')[0] === 2);
  ok('priceOf resolves o4-mini pricing', Array.isArray(ctx.__priceOf('o4-mini')) && ctx.__priceOf('o4-mini')[0] === 1.1);
}

/* ---------- 4. probeModel persists max_completion_tokens on 400 fallback ---------- */
{
  let calls = [];
  const ctx = {
    performance,
    MAXP: new Map(),
    setCap: (p, m, x) => { p.caps = p.caps || {}; p.caps[m] = { ...(p.caps[m] || {}), ...x }; },
    maxpSet: null,
    trimBase: b => String(b || '').replace(/\/+$/, ''),
    authH: () => ({ Authorization: 'Bearer test' }),
    accessOf: () => 'unknown',
    xf: async (_url, opt) => {
      const body = JSON.parse(opt.body);
      calls.push(body);
      if ('max_tokens' in body) {
        return {
          ok: false,
          status: 400,
          clone() { return this; },
          async text() { return '{"error":{"message":"Unsupported parameter: max_tokens is not supported with this model. Use max_completion_tokens instead."}}'; },
        };
      }
      return { ok: true, status: 200 };
    },
  };
  ctx.maxpSet = (rk, p, m, v) => { ctx.MAXP.set(rk, v); ctx.setCap(p, m, { maxp: v }); };
  vm.runInNewContext(`${fn('probeModel')}\nglobalThis.__probeModel = probeModel;`, ctx);
  const prov = { id: 'p1', format: 'openai', base: 'https://api.openai.com/v1', key: 'k' };
  const res = await ctx.__probeModel(prov, 'o4-mini');
  ok('probeModel succeeds via max_completion_tokens fallback', res.s === 'ok' && calls.length === 2);
  ok('probeModel persists maxpSet for max_completion_tokens', ctx.MAXP.get('p1|o4-mini') === 'max_completion_tokens' && prov.caps['o4-mini'].maxp === 'max_completion_tokens');
}

console.log(`Reliability regression: ${pass} passed, ${fail} failed`);
if (fails.length) {
  for (const f of fails) console.error('FAIL:', f);
  process.exit(1);
}
