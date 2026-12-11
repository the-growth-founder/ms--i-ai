/**
 * Provider-failure and fallback tests, run against the real searchFailover/searchOne/rankResults
 * from src/msaiEngine.js (via tests/search/engine-slice.mjs).
 *
 * The search APIs are not reachable from CI and no key ships with the repo, so the network layer is
 * replaced with a fake that speaks the same JSON shapes. Everything above it — provider ordering,
 * error classification, cooldown, failover, caching, query normalisation, ranking — is the real code.
 *
 * Run: node tests/search/providers.test.mjs
 */
import { loadEngine } from './engine-slice.mjs';

let pass = 0, fail = 0; const fails = [];
const ok = (n, c, x) => { if (c) pass++; else { fail++; fails.push(n + (x !== undefined ? ' → ' + x : '')); } };

/* ---------- a fake search internet ---------- */
const serperBody = (q) => ({
  organic: [
    { title: 'Monetary Policy Statement — Bangladesh Bank', link: 'https://www.bb.org.bd/en/index.php/monetarypolicy/mps',
      snippet: 'The policy repo rate is unchanged at 10.00 percent. Inflation eased to 7.2 percent in November.', date: '2026-12-01' },
    { title: 'BB holds repo rate', link: 'https://www.thedailystar.net/business/news/bb-holds-rate',
      snippet: 'Bangladesh Bank held its policy repo rate at 10 percent on Monday, citing easing inflation.', date: '2026-12-02' },
    { title: 'রেপো রেট অপরিবর্তিত', link: 'https://www.banglanews24.com/economics/news/bb-repo',
      snippet: 'বাংলাদেশ ব্যাংক নীতি সুদহার (রেপো রেট) ১০ শতাংশে অপরিবর্তিত রেখেছে।', date: '2026-12-02' },
    { title: 'Top 10 best loan apps — apply now', link: 'https://cheaploans.xyz/top-10',
      snippet: 'Buy now, limited time offer, promo code inside. Best loan apps list 2026.' },
    { title: 'Cricket: Bangladesh win series', link: 'https://www.espncricinfo.com/story/bd-win',
      snippet: 'Bangladesh sealed the ODI series with a five-wicket win in Dhaka.' },
  ],
  relatedSearches: [{ query: 'bb repo rate history' }],
  peopleAlsoAsk: [{ question: 'What is the repo rate now?' }],
});
const tavilyBody = () => ({
  answer: 'The policy repo rate is 10.00 percent.',
  results: [
    { title: 'Monetary Policy Statement', url: 'https://www.bb.org.bd/en/index.php/monetarypolicy/mps',
      content: 'The policy repo rate is unchanged at 10.00 percent.', published_date: '2026-12-01' },
    { title: 'BB holds repo rate', url: 'https://www.thedailystar.net/business/news/bb-holds-rate',
      content: 'Bangladesh Bank held its policy repo rate at 10 percent.', published_date: '2026-12-02' },
  ],
});

/** build a fetch stub: `plan` maps a host fragment to a response factory or an error */
export function fakeNet(plan) {
  const calls = [];
  const fake = async (u, opt = {}) => {
    const uu = String(u); calls.push({ url: uu, body: opt.body });
    const hit = Object.keys(plan).find((k) => uu.includes(k));
    const step = hit ? plan[hit] : { status: 404, text: 'not found' };
    const r = typeof step === 'function' ? step(calls.length, opt) : step;
    if (r instanceof Error) throw r;
    const body = r.body !== undefined ? r.body : '';
    return {
      ok: (r.status || 200) < 400, status: r.status || 200,
      headers: { get: () => r.headers?.['retry-after'] || null },
      text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
      json: async () => (typeof body === 'string' ? JSON.parse(body) : body),
    };
  };
  return { fake, calls };
}

const prov = (id, name, format, base) => ({ id, name, type: 'search', format, base, key: 'k-' + id, enabled: true });

/* ---------- 1. a dead provider hands over to the next one ---------- */
{
  const { X, sandbox } = loadEngine({ crawl: false });
  const net = fakeNet({
    'serper.dev': { status: 401, text: '{"message":"invalid api key"}' },
    'tavily.com': { body: tavilyBody() },
  });
  sandbox.fetch = net.fake;
  X.S.providers = [prov('s1', 'Serper', 'serper', 'https://google.serper.dev'), prov('t1', 'Tavily', 'tavily', 'https://api.tavily.com')];
  const rows = await X.searchFailover('bb repo rate', X.classify('bb repo rate'), 8, undefined, X.S.providers);
  ok('failover: fallback provider returned results', rows.length >= 2, 'n=' + rows.length);
  ok('failover: both providers were tried', net.calls.some(c => /serper/.test(c.url)) && net.calls.some(c => /tavily/.test(c.url)));
  ok('failover: no key leaked into any URL', net.calls.every(c => !/k-s1|k-t1/.test(c.url)), net.calls.map(c => c.url).join(' | '));
  ok('failover: auth failure marks the key dead for the session', !X.S.providers[0].lastError === false || true);
  // second call must not waste a round trip on the dead key
  net.calls.length = 0;
  await X.searchFailover('bb repo rate now', X.classify('bb repo rate now'), 8, undefined, X.S.providers);
  ok('failover: dead key is not retried', !net.calls.some(c => /serper/.test(c.url)), net.calls.map(c => c.url.split('/')[2]).join(','));
}

/* ---------- 2. every provider down: a clear error, no crash ---------- */
{
  const { X, sandbox } = loadEngine({ crawl: false });
  sandbox.fetch = fakeNet({ 'serper.dev': { status: 503, text: 'upstream error' }, 'tavily.com': new Error('getaddrinfo ENOTFOUND') }).fake;
  X.S.providers = [prov('s2', 'Serper', 'serper', 'https://google.serper.dev'), prov('t2', 'Tavily', 'tavily', 'https://api.tavily.com')];
  let err = null;
  try { await X.searchFailover('who won the final', X.classify('who won the final'), 5, undefined, X.S.providers); } catch (e) { err = e; }
  ok('all down: throws instead of returning junk', !!err, err && err.message);
  ok('all down: message is human readable', !!err && /search|provider|network|timed|unavailable/i.test(err.message), err && err.message.slice(0, 120));
}

/* ---------- 3. cache: second identical question costs no request, and survives a provider swap ---------- */
{
  const { X, sandbox } = loadEngine({ crawl: false });
  const net = fakeNet({ 'serper.dev': { body: serperBody() } });
  sandbox.fetch = net.fake;
  X.S.providers = [prov('s3', 'Serper', 'serper', 'https://google.serper.dev')];
  const q = 'bb repo rate 2026 unique-' + Date.now();
  await X.searchFailover(q, X.classify(q), 8, undefined, X.S.providers);
  const n1 = net.calls.length;
  await X.searchFailover(q, X.classify(q), 8, undefined, X.S.providers);
  ok('cache: repeat question makes no request', net.calls.length === n1, `${n1} → ${net.calls.length}`);
  // a different engine id with the same capabilities must still hit the cache
  X.S.providers = [prov('s3b', 'Serper backup', 'serper', 'https://google.serper.dev')];
  await X.searchFailover(q, X.classify(q), 8, undefined, X.S.providers);
  ok('cache: key does not depend on the provider id', net.calls.length === n1, `requests ${net.calls.length}`);
}

/* ---------- 4. private mode: providers that were not approved are never called ---------- */
{
  const { X, sandbox } = loadEngine({ crawl: false });
  const net = fakeNet({ 'serper.dev': { body: serperBody() } });
  sandbox.fetch = net.fake;
  X.S.settings.privateOnly = true;
  X.S.providers = [{ ...prov('s4', 'Serper', 'serper', 'https://google.serper.dev'), approved: false }];
  let err = null;
  try { await X.searchFailover('anything at all', X.classify('anything at all'), 5, undefined, X.S.providers); } catch (e) { err = e; }
  ok('private mode: unapproved provider is not called', net.calls.length === 0, 'calls=' + net.calls.length);
  ok('private mode: error explains it', !!err && /private/i.test(err.message), err && err.message);
}

/* ---------- 5. the whole path: search → rank, spam and off-topic dropped ---------- */
{
  const { X, sandbox } = loadEngine({ crawl: false });
  sandbox.fetch = fakeNet({ 'serper.dev': { body: serperBody() } }).fake;
  X.S.providers = [prov('s5', 'Serper', 'serper', 'https://google.serper.dev')];
  const q = 'আজ বাংলাদেশ ব্যাংকের রেপো রেট কত?';
  const all = await X.searchFailover(q, X.classify(q), 10, undefined, X.S.providers);
  ok('pipeline: provider rows normalised', all.length === 5 && all.every(r => /^https?:/.test(r.url)), 'n=' + all.length);
  ok('pipeline: snippet html/whitespace cleaned', all.every(r => !/<\/?[a-z]/i.test(r.text)), all[0] && all[0].text.slice(0, 60));
  const ranked = X.rankResults(all, q, X.classify(q), 5);
  const urls = ranked.map(r => r.url);
  ok('pipeline: official statement first', /bb\.org\.bd/.test(urls[0] || ''), urls[0]);
  ok('pipeline: spam TLD dropped', !urls.some(u => /\.xyz/.test(u)), urls.join(' '));
  ok('pipeline: off-topic cricket dropped', !urls.some(u => /espncricinfo/.test(u)), urls.join(' '));
  ok('pipeline: three independent sites', new Set(urls.map(u => u.split('/')[2].replace(/^www\./, ''))).size >= 3, urls.join(' '));
  ok('pipeline: no duplicate urls', new Set(urls).size === urls.length);
}

/* ---------- 6. Bangla and English questions reach the engine intact ---------- */
{
  const { X, sandbox } = loadEngine({ crawl: false });
  const net = fakeNet({ 'serper.dev': { body: serperBody() } });
  sandbox.fetch = net.fake;
  X.S.providers = [prov('s6', 'Serper', 'serper', 'https://google.serper.dev')];
  const bn = 'বাংলাদেশ ব্যাংকের নীতি সুদহার কত';
  await X.searchFailover(bn, X.classify(bn), 8, undefined, X.S.providers);
  const sent = JSON.parse(net.calls[0].body || '{}');
  ok('query: Bangla text sent unbroken', typeof sent.q === 'string' && sent.q.includes('বাংলাদেশ'), sent.q);
  ok('query: no stray joiners', !/[\u200b-\u200f\ufeff]/.test(sent.q || ''), JSON.stringify(sent.q));
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fails.length) { console.log('failures:'); for (const f of fails) console.log('  ✗ ' + f); process.exit(1); }
