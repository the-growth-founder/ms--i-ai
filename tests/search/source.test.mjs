/**
 * Source-intelligence tests (the r9 layer), run against the real functions inside
 * src/msaiEngine.js via tests/search/engine-slice.mjs.
 *
 * Every case here is a hand-labelled ground truth: the page URL/title/text is written out, the
 * expected label is written next to it, and the assertion compares the engine's answer to that
 * label. Nothing is scored by an AI, and no snapshot is compared against itself.
 *
 * Coverage: question-type source planning (8 types), source classification (11 categories),
 * article-level reliability, independence vs reprints, evidence spans, claim status
 * (verified / strongly supported / partially supported / conflicting / unverified),
 * contradiction detection, citation precision, coverage, and citation stripping.
 *
 * Run: node tests/search/source.test.mjs        (or npm run test:search:unit)
 */
import { loadEngine } from './engine-slice.mjs';

let pass = 0, fail = 0; const fails = [];
const ok = (n, c, x) => { if (c) pass++; else { fail++; fails.push(n + (x !== undefined ? ' → ' + x : '')); } };

const { X } = loadEngine({ crawl: false });
const NOW = Date.parse('2026-12-11T09:00:00Z');

/** a page as the pipeline would hold it after crawl */
const page = (id, url, title, text, extra = {}) => ({
  id, url, title, text, ts: NOW - 864e5, full: true, trust: 70, ...extra,
});

/* ================= 1. source planning: the answer type decides the source type ================= */
{
  const cases = [
    ['who is the current finance minister of Bangladesh', 'political'],
    ['what does the peer-reviewed literature say about statin side effects', 'scientific'],
    ['express 5 router middleware error, which version fixed it', 'technical'],
    ['Bangladesh Bank policy rate today', 'current'],
    ['what happened at the 1971 surrender ceremony', 'historical'],
    ['Postgres vs MySQL for a small app: which is better', 'comparative'],
    ['Bangladesh GDP growth rate 2025', 'statistical'],
    ['iPhone 17 price in Bangladesh and warranty', 'product'],
  ];
  for (const [q, want] of cases) {
    const p = X.r9Plan(q, X.classify(q));
    ok(`plan: "${q.slice(0, 38)}" → ${want}`, p.kind === want, p.kind);
    ok(`plan: ${want} asks for at least two source types`, (p.need || []).length >= 2, JSON.stringify(p.need));
    const wsum = Object.values(p.weight).reduce((a, b) => a + b, 0);
    ok(`plan: ${want} weights sum to 1`, Math.abs(wsum - 1) < 0.02, wsum.toFixed(3));
  }
  // a statistical question must weigh the primary dataset above general authority
  const st = X.r9Plan('Bangladesh GDP growth rate 2025', {}).weight;
  ok('plan: statistical weights primary source >= authority', st.primary >= st.authority, JSON.stringify(st));
  // a simple factual question is still "current"/"political", never a deep-research kind
  const simple = X.r9Plan('what is the capital of France', {});
  ok('plan: simple fact does not become a research type', !!simple.kind && simple.kind !== 'general', simple.kind);
}

/* ================= 2. classification: 11 categories on real URL patterns ================= */
{
  const cases = [
    ['https://www.bb.org.bd/en/index.php/monetarypolicy/mps', 'Official', 'government'],
    ['https://bbs.gov.bd/site/page/gdp', 'Official', 'government'],
    ['https://arxiv.org/abs/2401.01234', 'Academic', 'academic'],
    ['https://www.nature.com/articles/s41586-024-00001', 'Academic', 'academic'],
    ['https://www.thedailystar.net/business/news/x', 'News', 'news'],
    ['https://www.prothomalo.com/business/x', 'News', 'news'],
    ['https://www.thedailystar.net/opinion/x', 'Opinion', 'news'],
    ['https://medium.com/@someone/why-i-think-x', 'Blog', 'social'],
    ['https://someone.blogspot.com/2024/01/x.html', 'Blog', 'social'],
    ['https://github.com/expressjs/express/issues/1', 'Independent', 'independent'],
    ['https://www.prnewswire.com/news-releases/x', 'Press release', 'presswire'],
    ['https://en.wikipedia.org/wiki/Bangladesh_Bank', 'Reference', 'reference'],
    ['https://www.reddit.com/r/bd/comments/x', 'Social', 'social'],
    ['https://stackoverflow.com/questions/1', 'Forum', 'community'],
    ['https://news.google.com/articles/x', 'Aggregator', 'aggregator'],
    ['https://docs.aws.amazon.com/lambda/latest/dg/x.html', 'Official', 'docs'],
  ];
  for (const [url, kind, publisher] of cases) {
    const c = X.r9Classify({ url, title: 'sample title', text: 'sample body text with a sentence.' });
    ok(`classify: ${url.slice(8, 50)} → ${kind}`, c.kind === kind, c.kind);
    ok(`classify: publisher of ${url.slice(8, 32)} → ${publisher}`, c.publisher === publisher, c.publisher);
    ok(`classify: ${kind} always carries a reason`, Array.isArray(c.why) && c.why.length > 0);
  }
  // primary / secondary flags matter more than the label
  const gov = X.r9Classify({ url: 'https://www.bb.org.bd/x', title: 't', text: 'x' });
  ok('classify: a central-bank statement counts as primary', gov.primary === true && gov.official === true);
  const news = X.r9Classify({ url: 'https://www.thedailystar.net/x', title: 't', text: 'x' });
  ok('classify: a news report counts as secondary', news.secondary === true && news.primary === false);
  // publisher identity vs article role: the outlet stays "news", the article becomes an opinion piece
  {
    const op = X.r9Classify({ url: 'https://www.thedailystar.net/opinion/x', title: 't', text: 'x' });
    ok('classify: publisher identity survives an opinion path', op.publisher === 'news', op.publisher);
    ok('classify: the article role becomes Opinion', op.kind === 'Opinion' && op.opinion === true, op.kind);
    ok('classify: an opinion piece is not counted as reporting',
      op.secondary === false && op.primary === false, `primary=${op.primary} secondary=${op.secondary}`);
  }
  ok('classify: a press release is not treated as independent reporting',
    X.r9Classify({ url: 'https://www.prnewswire.com/x', title: 't', text: 'x' }).publisher === 'presswire');
  // Bangla institutions on .org.bd must not be collapsed to "org.bd"
  ok('root: bb.org.bd keeps its full root', X.r9Root('https://www.bb.org.bd/x') === 'bb.org.bd', X.r9Root('https://www.bb.org.bd/x'));
  ok('root: bbs.gov.bd keeps its full root', X.r9Root('https://bbs.gov.bd/x') === 'bbs.gov.bd');
  ok('root: co.uk is handled', X.r9Root('https://www.bbc.co.uk/news/x') === 'bbc.co.uk');
}

/* ================= 3. reliability: same page, different question, different score ================= */
{
  const official = page(1, 'https://www.bb.org.bd/en/mps', 'Monetary Policy Statement',
    'The policy repo rate remains unchanged at 10.00 percent. Inflation eased to 7.2 percent in November 2026.');
  const news = page(2, 'https://www.thedailystar.net/business/news/bb', 'BB holds repo rate',
    'Bangladesh Bank on Monday kept its policy repo rate at 10.00 percent while inflation eased to 7.2 percent.');
  const blog = page(3, 'https://medium.com/@x/repo', 'My view on the repo rate',
    'I think the repo rate is probably going to change soon, in my opinion nothing is certain.');

  const qCurrent = X.r9Plan('Bangladesh Bank policy rate today', {});
  const so = X.r9Reliability(official, X.r9Classify(official), qCurrent).score;
  const sn = X.r9Reliability(news, X.r9Classify(news), qCurrent).score;
  const sb = X.r9Reliability(blog, X.r9Classify(blog), qCurrent).score;
  ok('reliability: official statement > news report', so > sn + 8, `${so} vs ${sn}`);
  ok('reliability: news report > personal blog', sn > sb + 10, `${sn} vs ${sb}`);
  ok('reliability: scores stay inside 0..100', [so, sn, sb].every(s => s >= 0 && s <= 100), [so, sn, sb].join(','));

  const qSci = X.r9Plan('evidence on inflation targeting efficacy', {});
  const soSci = X.r9Reliability(official, X.r9Classify(official), qSci).score;
  const qDoc = X.r9Plan('express 5 router docs', {});
  const soDoc = X.r9Reliability(official, X.r9Classify(official), qDoc).score;
  ok('reliability: the weight vector is question-specific (score differs across question types)',
    new Set([Math.round(so), Math.round(soSci), Math.round(soDoc)]).size >= 2, `${so}/${soSci}/${soDoc}`);

  // a page with no author and no date is not as trustworthy for a time-sensitive question
  const undated = page(4, 'https://www.thedailystar.net/business/news/bb2', 'BB holds repo rate', news.text, { ts: null });
  ok('reliability: an undated page loses recency points',
    X.r9Reliability(undated, X.r9Classify(undated), qCurrent).score <= sn);
  // every score carries its reasons
  const r = X.r9Reliability(news, X.r9Classify(news), qCurrent);
  ok('reliability: reasons are human readable', r.why.length > 0 && r.why.every(w => typeof w === 'string' && w.length > 3), r.why.join('|'));
}

/* ================= 4. independence: copies are not confirmations ================= */
{
  const wire = 'Bangladesh Bank kept the policy repo rate unchanged at 10.00 percent on Monday, citing easing inflation at 7.2 percent.';
  const a = page(1, 'https://www.thedailystar.net/business/a', 'BB holds rate', wire);
  const b = page(2, 'https://www.dhakatribune.com/business/b', 'Rate held', wire);
  const c = page(3, 'https://www.kalerkantho.com/econ/c', 'সুদহার অপরিবর্তিত', wire);
  const gov = page(4, 'https://www.bb.org.bd/en/mps', 'Monetary Policy Statement', wire);
  // mark the three as a syndication cluster, as r5NusratGroups would
  for (const p of [a, b, c]) { p._syn = 's1'; p._synN = 3; }

  const ind = X.r9Independence([a, b, c, gov]);
  ok('independence: 4 pages = 4 sites', ind.sites === 4, ind.sites);
  ok('independence: copies collapse to fewer origins', ind.origins < ind.sites, `${ind.origins}/${ind.sites}`);
  ok('independence: reprints are counted as syndicated', ind.syndicated >= 2, ind.syndicated);
  ok('independence: the official record counts as primary', ind.primary >= 1, ind.primary);
  ok('independence: empty input does not throw', X.r9Independence([]).origins === 0);
}

/* ================= 4b. selection keeps the required source type ================= */
{
  const q = 'Bangladesh Bank policy rate today';
  const plan = X.r9Plan(q, {});
  const list = [
    page(1, 'https://www.thedailystar.net/a', 'BB holds rate', 'Bangladesh Bank held the repo rate.'),
    page(2, 'https://www.prothomalo.com/b', 'সুদহার', 'বাংলাদেশ ব্যাংক সুদহার অপরিবর্তিত রেখেছে।'),
    page(3, 'https://www.dhakatribune.com/c', 'Rate held', 'The repo rate was held.'),
    page(4, 'https://www.bb.org.bd/en/mps', 'Monetary Policy Statement', 'The policy repo rate remains unchanged at 10.00 percent.'),
  ];
  const out = [list[0], list[1], list[2]];
  X.r9NeedPick(list, {}, out, 3, plan);
  ok('needPick: the official record makes it into the selection', out.some(r => /bb\.org\.bd/.test(r.url)), out.map(r => r.url).join(','));
  ok('needPick: the selection does not grow past its cap', out.length <= 3, out.length);
  const noPlan = [list[0]];
  X.r9NeedPick(list, {}, noPlan, 3, null);
  ok('needPick: no plan → untouched', noPlan.length === 1);
  const already = [list[3]];
  X.r9NeedPick(list, {}, already, 3, plan);
  ok('needPick: an already-satisfied need is not duplicated', already.filter(r => /bb\.org\.bd/.test(r.url)).length === 1);
}

/* ================= 5. evidence: a snippet is not a page ================= */
{
  const s = page(1, 'https://www.bb.org.bd/en/mps', 'MPS',
    'The policy repo rate remains unchanged at 10.00 percent. The committee said inflation eased to 7.2 percent.');
  const ev = X.r9Evidence({ text: 'Inflation eased to 7.2 percent', ids: [1], nums: ['7.2'] }, [s]);
  ok('evidence: an exact sentence is found', Array.isArray(ev) && ev[0].status === 'supporting', JSON.stringify(ev));
  const span = (ev && ev[0] && ev[0].text) || '';
  ok('evidence: the returned span is a sub-sentence quote, not the whole page', span.length > 0 && span.length <= 180, String(span).length);

  const wrong = X.r9Evidence({ text: 'Inflation eased to 3.1 percent', ids: [1], nums: ['3.1'] }, [s]);
  ok('evidence: a number the page does not contain is not evidence',
    !wrong.length || wrong[0].status !== 'supporting', JSON.stringify(wrong));

  const snipOnly = page(2, 'https://example.com/x', 'x', 'Inflation eased to 7.2 percent', { full: false });
  const ev2 = X.r9Evidence({ text: 'Inflation eased to 7.2 percent', ids: [2], nums: ['7.2'] }, [snipOnly]);
  ok('evidence: a search snippet alone is marked as not opened',
    Array.isArray(ev2) && ev2[0] && ev2[0].status === 'snippet-only', JSON.stringify(ev2));
}

/* ================= 6. claim status: the five levels ================= */
{
  const text1 = 'The policy repo rate is unchanged at 10.00 percent.';
  const text2 = 'Bangladesh Bank kept the repo rate at 10.00 percent on Monday.';
  const srcs = [
    page(1, 'https://www.bb.org.bd/en/mps', 'MPS', text1),
    page(2, 'https://www.thedailystar.net/business/a', 'BB holds rate', text2),
    page(3, 'https://www.dhakatribune.com/b', 'Rate', 'Bangladesh Bank left the rate at 10.00 percent.', { full: false }),
  ];
  const ind = X.r9Independence(srcs);
  const claims = [
    { dim: 'Rate', text: 'The repo rate is 10.00 percent', ids: [1, 2], domains: ['bb.org.bd', 'thedailystar.net'], nums: ['10.00'] },
    { dim: 'Rate', text: 'The repo rate is 10.00 percent', ids: [1], domains: ['bb.org.bd'], nums: ['10.00'] },
    { dim: 'Rate', text: 'The repo rate is 13.5 percent', ids: [2], domains: ['thedailystar.net'], nums: ['13.5'] },
    { dim: 'Rate', text: 'The rate will fall next quarter', ids: [3], domains: ['dhakatribune.com'], nums: [] },
    { dim: 'Other', text: 'The bank was founded in 1971', ids: [], domains: [], nums: ['1971'] },
  ];
  const v = X.r9Verify(claims, srcs, ind);
  ok('verify: returns one verdict per claim', v.length === claims.length, v.length);
  ok('verify: two independent pages = verified', /verif/i.test(v[0].status) && !/un|strong|partial|conflict/i.test(v[0].status), v[0].status);
  ok('verify: one page = strongly supported, not verified', /strong/i.test(v[1].status), v[1].status);
  ok('verify: a figure the cited page lacks = conflicting', /conflict/i.test(v[2].status), v[2].status);
  ok('verify: snippet-only support = partially supported', /partial/i.test(v[3].status), v[3].status);
  ok('verify: no citation at all = unverified', /unverif/i.test(v[4].status), v[4].status);
  ok('verify: every verdict explains itself', v.every(x => typeof x.reason === 'string' && x.reason.length > 8));
  ok('verify: statuses are drawn from the five agreed labels',
    v.every(x => ['verified', 'strongly supported', 'partially supported', 'conflicting', 'unverified'].includes(x.status)),
    [...new Set(v.map(x => x.status))].join(','));
}

/* ================= 7. contradictions ================= */
{
  const claims = [
    { dim: 'Rate', text: 'Bangladesh Bank cut the repo rate to 9.50 percent in December 2026', ids: [1], nums: ['9.50', '2026'], status: 'strongly supported' },
    { dim: 'Rate', text: 'Bangladesh Bank kept the repo rate at 10.00 percent in December 2026', ids: [2], nums: ['10.00', '2026'], status: 'strongly supported' },
    { dim: 'Other', text: 'The bank has 12 branches', ids: [3], nums: ['12'], status: 'unverified' },
  ];
  const c = X.r9Conflicts(claims);
  ok('conflicts: the opposing figures in one dimension are found', c.length === 1, c.length);
  ok('conflicts: both sides are returned with their sources', !!c[0] && c[0].a.ids.length && c[0].b.ids.length);
  ok('conflicts: an unrelated claim is not paired', !c.some(x => (x.a.text + x.b.text).includes('12 branches')));
  ok('conflicts: empty input is safe', X.r9Conflicts([]).length === 0);
}

/* ================= 8. citation integrity ================= */
{
  const srcs = [
    page(1, 'https://www.bb.org.bd/en/mps', 'MPS', 'The policy repo rate remains unchanged at 10.00 percent. Inflation eased to 7.2 percent in November 2026.'),
    page(2, 'https://www.thedailystar.net/business/a', 'BB holds rate', 'Bangladesh Bank kept the repo rate at 10.00 percent on Monday.'),
  ];
  const answer = 'Bangladesh Bank held the repo rate at 10.00 percent [1][2]. The rate will fall next year [2].';
  const map = X.r9CiteMap(answer, srcs);
  ok('citeMap: one entry per cited claim', map && Array.isArray(map.map) && map.map.length >= 2, map && map.map.length);
  ok('citeMap: precision is a number between 0 and 1', map.precision >= 0 && map.precision <= 1, map.precision);
  ok('citeMap: every entry has a status', map.map.every(x => typeof x.status === 'string' && x.status.length > 0), JSON.stringify(map.map.map(x => x.status)));

  const au = X.r9Audit(answer, srcs);
  ok('audit: returns rewritten text and its map', !!au && typeof au.text === 'string' && Array.isArray(au.map));
  ok('audit: the supported citation survives', /\[1\]/.test(au.text), au.text);
  ok('audit: an out-of-range citation id is removed', !/\[9\]/.test(X.r9Audit('x [9]', srcs).text));
  ok('audit: a citation with no support is dropped or flagged',
    au.dropped.length > 0 || (Array.isArray(au.map) && au.map.some(x => x.status !== 'supported')), JSON.stringify(au.dropped));
  ok('audit: text without citations is untouched', X.r9Audit('plain answer', srcs).text === 'plain answer');
}

/* ================= 9. coverage ================= */
{
  const srcs = [page(1, 'https://www.bb.org.bd/en/mps', 'MPS', 'The policy repo rate remains unchanged at 10.00 percent.'),
    page(2, 'https://www.thedailystar.net/a', 'X', 'Bangladesh Bank kept the repo rate at 10.00 percent.')];
  const good = X.r9Coverage('what is the repo rate', 'The repo rate is 10.00 percent [1][2].', srcs, []);
  ok('coverage: a well-covered question passes', good.ok === true, JSON.stringify(good));
  const bad = X.r9Coverage('what is the repo rate and what is the inflation target and what is the reserve level',
    'The repo rate is 10.00 percent.', srcs, []);
  ok('coverage: unaddressed parts are reported', bad.parts > bad.covered, `${bad.covered}/${bad.parts}`);
  ok('coverage: empty input returns null instead of throwing', X.r9Coverage('', '', [], []) === null);
}

/* ================= 9b. a short page is still evidence; a wrong figure is still wrong ================= */
{
  const short = page(1, 'https://www.bb.org.bd/en/mps', 'MPS', 'repo rate 10.00 percent');
  const e1 = X.r9Evidence({ text: 'repo rate 10.00', ids: [1], nums: ['10.00'] }, [short]);
  ok('short page: a one-line record still supports its own sentence', e1[0].status === 'supporting', JSON.stringify(e1));
  const e2 = X.r9Evidence({ text: 'inflation is 3.1 percent', ids: [1], nums: ['3.1'] }, [short]);
  ok('short page: a figure it does not contain is still a mismatch', e2[0].status === 'number-mismatch', JSON.stringify(e2));
  const e3 = X.r9Evidence({ text: 'the repo rate was left unchanged', ids: [1], nums: [] }, [short]);
  ok('number-free claim: supported by the page sentence', e3[0].status === 'supporting', JSON.stringify(e3));
}

/* ================= 10. the pre-answer coverage gate ================= */
{
  const srcs = [page(1, 'https://www.bb.org.bd/en/mps', 'Monetary Policy Statement',
    'The policy repo rate is unchanged at 10.00 percent.')];
  const gap = X.r9SourceGap('what is the repo rate and the inflation target for 2027', srcs);
  ok('gap: an uncovered part of the question is found', gap.missing.includes('inflation') && gap.missing.includes('2027'), JSON.stringify(gap.missing));
  ok('gap: a mostly-uncovered question is flagged thin', gap.thin === true);
  const small = X.r9SourceGap('what is the repo rate', srcs);
  ok('gap: a covered question is not flagged', small.thin === false, JSON.stringify(small));
  ok('gap: no sources → null, not a crash', X.r9SourceGap('anything', []) === null);
  const rules = X.r9Prompt({ plan: X.r9Plan('what is the repo rate', {}), indep: X.r9Independence(srcs), conflicts: [], coverage: gap, weak: 0 }, 'what is the repo rate');
  ok('gap: the model is told what the sources do not cover', /do not clearly cover|not clearly/i.test(rules), rules.slice(-160));
}

/* ================= 10. the prompt handed to the model ================= */
{
  const q = 'Bangladesh Bank policy rate today';
  const p = X.r9Plan(q, X.classify(q));
  const srcs = [page(1, 'https://www.bb.org.bd/en/mps', 'MPS', 'repo rate 10.00 percent'),
    page(2, 'https://www.thedailystar.net/a', 'BB', 'repo rate 10.00 percent')];
  const ind = X.r9Independence(srcs);
  const txt = X.r9Prompt({ plan: p, indep: ind, conflicts: [], coverage: null, weak: 0 }, q);
  ok('prompt: is a non-empty instruction block', typeof txt === 'string' && txt.length > 80, typeof txt === 'string' && txt.length);
  ok('prompt: names the independent origin count', /independent/i.test(txt));
  ok('prompt: tells the model what to prefer', /prefer|primary|official/i.test(txt));
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fails.length) { console.log(fails.map(f => '  ✗ ' + f).join('\n')); process.exit(1); }
