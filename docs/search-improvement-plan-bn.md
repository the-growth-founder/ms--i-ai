# MS-@i — সার্চ ফিচার ইমপ্রুভমেন্ট: সম্পূর্ণ প্ল্যান

> ডকুমেন্টের ভিত্তি: `src/msaiEngine.js` (৪,৬৬১ লাইন) — বিশেষত `SEARCH PIPELINE` ব্লক (লাইন ৪০১–১৭০০), `rankResults` (৯৮৪), `crawlTop` (১৪০৩), `research()` (১৬০৬), `send()`-এর কনটেক্সট বিল্ড (৩৯১৭–৩৯৩০), `verifyCites` (২৭৩৯), `searchLibrary` (৩৩০৩)।
>
> লক্ষ্য: **Perplexity / ChatGPT Search / Google AI Mode-এর মতো** অনুভূতি — অর্থাৎ কম ভুল তথ্য, ভালো সোর্স, দ্রুত উত্তর, স্পষ্ট সাইটেশন — কিন্তু আপনার আর্কিটেকচার (user-key based, BYO API, client-side, PWA+APK) না ভেঙে।

---

## ০. আজই শুরু করুন: রেপোতে যা যোগ হয়েছে

| ফাইল | কী |
|---|---|
| `docs/search-improvement-plan-bn.md` | এই প্ল্যান |
| `tests/search/golden.jsonl` | ২০টি টেস্ট কেস (বাংলা + ইংরেজি, ৮ ধরনের প্রশ্ন) |
| `tests/search/snapshots/bn-fresh-01.json` | একটি ডেমো স্ন্যাপশট (আসল রেকর্ডিং দিয়ে বদলান) |
| `tests/search/README.md` | কেস লেখা, রেকর্ড করা, চালানোর নিয়ম |
| `scripts/eval-search.mjs` | মেট্রিক্স রানার (recall/MRR/dup/p95) |

```bash
npm run eval:search:snapshot        # রেকর্ড করা `out` তালিকা মাপে — কোড বদলাতে হয় না
npm run eval:search                 # র‍্যাংকার কোড থাকলে সেটা দিয়ে চালায়
npm run eval:search -- --min-recall 0.75   # CI গেট
```

> ⚠️ **পরীক্ষিত জরুরি ব্যাপার:** `src/msaiEngine.js`-এর প্রায় সব সার্চ-ফাংশন `initMsAiApp()`-এর
> ভেতরে। তাই ফাইলের শেষে `export { rankResults }` দিলে Vite বিল্ড ভাঙে (আমি চেষ্টা করে রিভার্ট
> করেছি; `tsc` ও `vite build` এখন সবুজ)। সঠিক পথ §৬.৯-এ।

---

## ১. এক নজরে: আপনার সার্চ এখন কতটা শক্ত (এবং কোথায় দুর্বল)

### ১.১ যা ইতিমধ্যেই ভালো আছে (এগুলো ভাঙবেন না)

| ক্ষমতা | কোড | মন্তব্য |
|---|---|---|
| Query planning (LLM + fallback) | `planQueries()` ~৬৩৩, `r6ShabnamPlan` | subs, entities, xq, period, scope — খুব সমৃদ্ধ |
| Multi-provider failover + health | `searchFailover` ৮৪১, `r5FoNote`/`r5FoLive` | auth/quota dead-mark, cooldown backoff — প্রোডাকশন গ্রেড |
| Hedged parallel search | `r5SumaiyaHedge` ৮২৪ | ২য় প্রোভাইডার সমান্তরালে |
| RRF + trust + freshness ranking | `rankResults` ৯৮৪ | ৪০+ regex ফিচার |
| Entity resolution / namesake filter | `r5Rafiq*` ৬৪৮ | Bangla/Latin phonetic fold — দুর্দান্ত |
| Contradiction, agreement, gap notes | `r5SadiaConflicts`, `r5OmarAgree`, `r5HabibNote` | মডেলকে সতর্ক করার ব্যবস্থা |
| Citation verification | `verifyCites` ২৭৩৯, `r5PriyaClaim` ২৭৭৭ | সংখ্যা/নাম সোর্সে আছে কি না দেখা হয় |
| Prompt-injection fence | `untrustedPage()` ৩২৪৪ | `<untrusted_page_text>` |

এগুলো আপনার প্রতিযোগী-সুবিধা। নিচের কাজগুলো **যোগ করলে** এই ভিত্তি আরও ফল দেবে।

### ১.২ শনাক্ত করা দুর্বলতা (গুরুত্ব অনুসারে)

| # | সমস্যা | কোথায় | প্রভাব |
|---|---|---|---|
| D1 | **মাপার কোনো উপায় নেই** — কোনো golden set, eval, বা রিগ্রেশন টেস্ট নেই। `r5BijoyEval` শুধু প্রতি-অনুরোধে হিউরিস্টিক স্কোর দেয়, কোথাও জমা হয় না | ১৬৭৮ | কোনো পরিবর্তন ভালো না খারাপ — বোঝার উপায় নেই |
| D2 | **Page reader (crawl) এ failover নেই** — শুধু `provs('crawl')[0]` ব্যবহার হয় | `crawlTop` ১৪০৩, `readPage` ২৪০৯ | এক প্রোভাইডারের কোটা শেষ = "read full page" চুপচাপ বন্ধ, সোর্স শুধু snippet-এ সীমিত |
| D3 | **ওয়েবে (PWA) crawl provider ছাড়া পুরো পাতা পড়া যায় না** — ব্রাউজারে CORS ব্লক করে; `server.ts` আছে কিন্তু ব্যবহার হচ্ছে না | `fetchPageText0` ৩২৩৯ | মোবাইল ব্রাউজারে সোর্সের গভীরতা কম, Deep Research দুর্বল |
| D4 | **Provider health + domain votes শুধু মেমোরিতে** — রিলোড করলেই হারায় | `R5F`, `R5A_STAT`, `SRCH_CACHE` | প্রতিবার মৃত কী আবার চেষ্টা, শেখা ভোট নষ্ট, ক্যাশ ঠান্ডা থেকে শুরু |
| D5 | **ক্যাশের key-তে প্রোভাইডার id ঢোকে** (`ps`), তাই একই প্রশ্ন অন্য প্রোভাইডারে গেলে ক্যাশ মিস; TTL ১০/৩ মিনিট, reload-এ সব হারায় | `srchCacheKey` ৭২১ | পুনরাবৃত্তি ও রিফ্রেশে দ্রুততা/খরচ দুটোই নষ্ট |
| D6 | **Content-level near-duplicate ধরা হয় না** — শুধু URL canon + title prefix; একই ওয়্যার স্টোরি ৬ সোর্সে = "৬টি স্বতন্ত্র সোর্স" ভাব | `rankResults` ৯৮৪, `r5TaslimTrim` ১৩৮৩ (O(n²)) | ভুয়া নিশ্চয়তা, কনটেক্সট নষ্ট |
| D7 | **প্রোভাইডারের বিনামূল্যের সিগন্যাল অব্যবহৃত** — Serper `peopleAlsoAsk`/`relatedSearches`, Tavily `include_answer` (hard-coded false), Exa `highlights` | `searchOne` ৬৮৭–৭০১ | ফ্রি কোয়েরি এক্সপেনশন ও ডাইরেক্ট অ্যানসার হারাচ্ছেন |
| D8 | **Rerank নেইলে শুধু heuristics** — `r5LamiaRerank` ভালো, কিন্তু LLM mini দিয়ে top-12 rerank-এর সুযোগ নেই | ১৪০৬ | জটিল প্রশ্নে টপ-৫ সোর্সের গুণ মাঝে মাঝে দুর্বল |
| D9 | **ইমপ্লিসিট ফিডব্যাক নেই** — ریजেনারেট/পুনরায়-জিজ্ঞাসা/সাইটেশন ক্লিক = "উত্তরটা কাজ করেনি/কাজ করেছে" — এগুলো কোথাও লগ হয় না | `voteSrc` ৩৫১১ | র‍্যাংকিং শুধু এক্সপ্লিসিট ভোটে শেখে (খুব কম ডেটা) |
| D10 | **UI-তথ্য অসঙ্গতি**: `DEF.settings.maxSources=10` কিন্তু Settings→Search-এ শুধু 2–6 বাটন | ৫০ vs ৪৫৭৮ | ব্যবহারকারী ১০ সোর্স চাইলে পারবে না; কোড ১০ ধরে হিসাব করে |
| D11 | **ইউজার-কন্ট্রোল নেই**: সময়-সীমা (Today/Week), স্কোপ (News/Academic/Forum), ডোমেইন ব্লক/ফেভারিট — কোনো টগল নেই | `PAGES.tools` ৪৫৭৪, globe popover ৪২০৩ | "অন্য সাইট"-গুলোর প্রাথমিক ফিচার |
| D12 | **স্ট্যাটিক ডোমেইন লিস্ট** (`AUTH/NEWS/ACADS`) কোডে পোড়া; একই লজিক দুই বার (`trustOf` + `r5FarhanTrust`) | ৮৪৫–৮৬০ | ডুপ্লিকেট, تحديث করা কষ্ট |
| D13 | **Crawl politeness নেই** — `Promise.all`-এ ৬টা পাতা একসাথে, host প্রতি সীমা নেই | `crawlTop` ১৪০৩ | কোনো সাইট ব্লক করলে সেশন-ব্যাপী ব্যর্থতা |
| D14 | **স্নিপেট prompt-injection fence-এ নেই** — শুধু full page `untrustedPage`-এ; CTX ব্লকে সোর্স কাঁচা | ৩৯১৭ | SEO স্প্যাম পেজ `Ignore previous instructions` ঢুকাতে পারে |
| D15 | **Bangla নরমালাইজেশন দুর্বল** — ZWJ/ZWNJ, চন্দ্রবিন্দু, ো-কার অর্ডার, suffix (-গুলো/-দের/-তে) স্ট্রিপিং নেই; transliteration লিস্ট hard-coded (৩৫টি) | `toks` ৮৯৯, `r5RafiqFold` ৬৪৮, `R6T_GROUPS` ৭৬৫ | বাংলা কোয়েরিতে recall কম, উপসর্গ-সহ শব্দ মেলে না |
| D16 | **প্রতি সোর্সে ডজনবার re-tokenize** — ৪০+ ফাংশন প্রতিটি `toks()` কল করে, `r5TaslimTrim`-এ O(n²) লুপ | ১৩৮৩ | মোবাইলে CPU/ব্যাটারি, দেরি |
| D17 | **Planner = এক বিশাল JSON (৩০+ ফিল্ড)** | ৬৩৪ | truncate/parse fail হলে সব ফিচার একসাথে হারায় |
| D18 | **ফলো-আপ প্রশ্ন সাজেশন নেই** (Perplexity-র প্রধান UX), সোর্স-কার্ড প্রগ্রেসিভ দেখায় না | `msgHTML` ৩৪৬৮ | perceived quality কম |
| D19 | **`needsSearch` শুধু regex** — "চাঁদে কী নতুন মিশন" টাইপে সার্চ মিস হতে পারে | ৪২৭ | অটো-সার্চ সিদ্ধান্ত ভুল |
| D20 | **বাজেট hard-coded** (`SEARCH_BUDGET=7`, `MAX_PLANNED_QUERIES=4`) ইনটেন্ট/ডেপথ অনুযায়ী বদলায় না | ৭১১ | সহজ প্রশ্নে বেশি খরচ, জটিলে কম |

---

## ২. প্রায়োরিটি ম্যাট্রিক্স

| প্রায়োরিটি | কাজ | প্রভাব | পরিশ্রম |
|---|---|---|---|
| **P0 (এখনই, ১–২ দিন)** | Eval harness + golden set (D1), crawl failover (D2), health/votes persist (D4), cache L2 + provider-free key (D5), free provider signals (D7), maxSources UI fix (D10) | খুব বেশি / কম | কম |
| **P1 (১–২ সপ্তাহ)** | Content dedupe (D6), LLM rerank (D8), implicit feedback (D9), user scope/time controls (D11), Bangla normalizer + suffix (D15), token cache (D16), snippet fencing (D14) | বেশি / মধ্যম | মধ্যম |
| **P2 (৩–৬ সপ্তাহ)** | Server-side reader proxy (D3), pipeline modularization + adaptive budget (D20), progressive UI + follow-ups (D18), planner split (D17), learned rank weights (D12/D8 ফলো-আপ) | মধ্যম-বেশি / বেশি | বেশি |

---

## ৩. "অন্য AI সাইট" কী করে — আর আপনার কী নেওয়া উচিত

| সাইট | মূল কৌশল | আপনার অবস্থা | করণীয় |
|---|---|---|---|
| **Perplexity** | Query fan-out (৫–১০ সাব-কোয়েরি), passage-level citation, answer + source chips + follow-ups, Pro Search multi-step | subs/queries আছে ✅, passage pick আছে (`r5SajidPick`) ✅, follow-up ❌ | §৬.১ follow-up API, §৬.২ passage scorer |
| **ChatGPT Search** | মডেল নিজেই ঠিক করে সার্চ দরকার কি না; inline citation chip (title + domain), কোনো কোয়েরি-লিস্ট UI নেই | `needsSearch` regex only | §৭ (hybrid decision) |
| **Google AI Mode** | Query fan-out + diverse sources + freshness label | ✅ আংশিক | §৬.৩ ডাইভার্সিটি গ্যারান্টি, §৬.৪ তাজা লেবেল |
| **Bing Copilot** | Grounding answer + "See more" সোর্স, ফ্ল্যাগ করা অনিশ্চয়তা | `srchNotes` আছে | §৬.৫ কনফিডেন্স লাইন |

**মূল শেখা:** এদের গোপন অস্ত্র নতুন মডেল নয় — **১) মাপা eval loop, ২) বেশি/বৈচিত্র্যময় retrieval, ৩) দৃশ্যমান সাইটেশন + অনিশ্চয়তা**। তিনটাই আপনার কাছে যোগ করার জায়গা আছে।

---

## ৪. P0 — বিস্তারিত ডিজাইন (এই সপ্তাহে)

### ৪.১ D1 — Eval harness + golden set (সবচেয়ে গুরুত্বপূর্ণ)

**কেন আগে:** এরপরের প্রতিটি পরিবর্তন "ভালো হয়েছে কি না" মাপা যায়।

**ধাপ ১ — pure ফাংশন বের করা।** `rankResults`, `classify`, `canon`, `toks`, `normQuery`, `trustOf`, `r5FarhanTrust`, `srchCacheKey`, `r5RafiqFold` ইত্যাদি DOM-নির্ভর নয়। এদের `src/search/` ফোল্ডারে হেল্পার হিসেবে রপ্তানি করুন (এখন `msaiEngine.js`-এ থেকে যাক, শুধু `export` করুন):

```js
// src/msaiEngine.js — ফাইলের শেষে
export { rankResults, classify, canon, toks, normQuery, r5FarhanTrust, trustOf, srchCacheKey };
```

**ধাপ ২ — golden set (৪০–৬০ কুয়েরি, বাংলা+ইংরেজি, ৬ ধরনের)।** `tests/search/golden.jsonl`:

```jsonl
{"id":"bn-news-01","q":"আজ বাংলাদেশ ব্যাংকের রেপো রেট কত?","lang":"bn","type":"fresh","must_include_domains":["bb.org.bd","thedailystar.net"],"must_match":["রেপো|repo"],"no_match":["ক্রিকেট|cricket"],"max_age_days":30}
{"id":"en-code-01","q":"Express 5 route wildcard syntax error","lang":"en","type":"code","must_include_domains":["expressjs.com","github.com","stackoverflow.com"]}
{"id":"bn-person-01","q":"মুহাম্মদ ইউনূসের সাম্প্রতিক ভূমিকা কী?","lang":"bn","type":"person_bio","must_match":["ইউনূস|Yunus"]}
{"id":"en-list-01","q":"list all Bangladesh Bank governors with tenure years","lang":"en","type":"enum","min_distinct_roots":5}
```

**ধাপ ৩ — রানার** `scripts/eval-search.mjs` (আপনার `scripts/` ফোল্ডার আছে):

- প্রতিটি কুয়েরিতে `research()` চালায় না (LLM/API দরকার), বরং **জমা করা results snapshot** দিয়ে `rankResults` চালায় → ধীরতা ০, ডিটারমিনিস্টিক।
- স্ন্যাপশট: `tests/search/snapshots/<id>.json` — `npm run eval:record -- --id bn-news-01` দিয়ে একবার রেকর্ড।
- মেট্রিক্স: **Recall@10, MRR, domain-hit, cross-lingual recall, near-dup ratio, p50/p95 rank-time, Bangla recall vs English recall**।
- বাজেট: precision@5 ≥ 0.6, recall@10 ≥ 0.75, dup ≤ 10%।
- CI: `.github/workflows`-এ নতুন job; PR-এ regression > 3% হলে ফেল।

```js
// scripts/eval-search.mjs (স্কেলেটন)
import fs from 'fs';
const gold = fs.readFileSync('tests/search/golden.jsonl','utf8').trim().split('\n').map(JSON.parse);
const snap = id => JSON.parse(fs.readFileSync(`tests/search/snapshots/${id}.json`,'utf8'));
const {rankResults, classify, canon} = await import('../src/search/rank.js');
let R=0,RR=0,n=0,dupTot=0,rankMs=[];
for (const g of gold){ const {all} = snap(g.id); const c = classify(g.q);
  const t0=performance.now(); const out = rankResults(all,g.q,c,10); rankMs.push(performance.now()-t0);
  const hit = g.must_include_domains?.filter(d=>out.some(r=>new URL(r.url).hostname.endsWith(d)));
  R += hit?.length ? hit.length/g.must_include_domains.length : 1;
  const first = out.findIndex(r=>g.must_include_domains?.some(d=>new URL(r.url).hostname.endsWith(d)));
  RR += first>=0 ? 1/(first+1) : 0; n++;
  dupTot += dupRatio(out);  // shingle-based (§৫.১)
}
console.log({recall:+(R/n).toFixed(3), mrr:+(RR/n).toFixed(3), dup:+(dupTot/n).toFixed(3), p95: pct(rankMs,95)});
```

**সফলতার মাপকাঠি:** প্রথম দিনেই ২০টি কুয়েরি যথেষ্ট। ৩০ মিনিটে রেকর্ড, তারপর প্রতিটি PR-এ ৫ সেকেন্ডে স্কোর।

---

### ৪.২ D2 — Crawl provider failover (search-এর মতোই)

```js
// crawlTop-এর আগে — src/msaiEngine.js
const R5C={h:new Map(),dead:new Map()};
function r5CrawlOrder(){try{
  return provs('crawl').filter(approvedOk).filter(p=>{const d=R5C.dead.get(p.id);
    return !d || (p.key||'')!==d.key;});
}catch{return provs('crawl').filter(approvedOk)}}
async function readPageAny(url,signal){ // readPage-এর failover র‍্যাপার
  const order=r5CrawlOrder(); let lastErr=null;
  for(const cp of order){
    try{
      const raw=await readPageRaw(cp,url,signal);
      if(raw&&String(raw).trim().length>200){return cleanPageText(String(raw).slice(0,400000))}
      R5C.h.set(cp.id,(R5C.h.get(cp.id)||0)+1);
    }catch(e){ if(e.name==='AbortError')throw e;
      lastErr=e; const cls=classifyErr(e);
      if(cls==='auth'||cls==='credit'||cls==='perm')R5C.dead.set(cp.id,{key:cp.key||'',cls});
    }
  }
  if(!order.length)return '';
  // শেষ চেষ্টা: সরাসরি fetch (native/ CORS-allowed হলে)
  return r5MahinDirect(url)|| (lastErr?'':'' );
}
```

তারপর `crawlTop`, `siteDirect`, `fetchPageText0`-এ `readPage(cp,…)` → `readPageAny(url,signal)`।

**পরিমাপ:** "Reading N pages" ধাপে `read`-সফলতার হার লগ করুন: `log('Search: crawled '+ok+'/'+targets.length)`। আগে/পরে তুলনা করুন।

---

### ৪.৩ D4 — health + domain votes + priors persist (ইনক্রিমেন্টাল, সংবেদনশীল নয়)

শুধু **সংখ্যা** সেভ হবে, কোনো ক্যাশ টেক্সট বা কী নয়।

```js
// DEF-এ যোগ করুন: settings.none, বরং top-level:
S.searchStats = S.searchStats || {providers:{},domains:{},v:1};

function statsLoad(){try{const x=S.searchStats;for(const [id,e] of Object.entries(x.providers||{})){
  const age=(Date.now()-(e.t||0))/864e5;
  if(age<14){ R5A_STAT.set(id,{ok:e.ok,ms:e.ms});
    if(e.dead&&(Date.now()-(e.dt||0))<3*864e5) R5F.dead.set(id,{key:e.key,cls:e.cls,err:new Error('Saved: '+e.cls)}) }
}}catch{}}
function statsSave(){try{const P={};
  for(const [id,e] of R5A_STAT) P[id]={ok:+e.ok.toFixed(3),ms:Math.round(e.ms),t:Date.now()};
  for(const [id,d] of R5F.dead){P[id]={...(P[id]||{}),dead:1,key:d.key,cls:d.cls,dt:Date.now()}}
  S.searchStats.providers=P; save();}catch{}}
// r5ArifTime-এর up() ও r5FoNote/r5FoOk-এ throttle করে statsSave() ডাকুন (৫ সেকেন্ডে একবার)
```

ডোমেইন-ভিত্তিক ভোট (`S.srcVotes`) ইতিমধ্যেই persist হয় ✅ — শুধু **কোয়েরি-ক্লাসভিত্তিক** করুন:

```js
// voteSrc(d,v,i) → S.srcVotes[d] এর পাশে
S.srcVotesCls = S.srcVotesCls||{};
const cls=cur()?.msgs[i]?.intent?.type||'general';
S.srcVotesCls[cls] = S.srcVotesCls[cls]||{};  // {domain: {s:score,n:count}}
```

`voteBoost(url,cls)` → ক্লাস-নির্দিষ্ট বোনাস + গ্লোবাল, ওজন: ০.৬ ক্লাস + ০.৪ গ্লোবাল। (news-এ `thedailystar.net` ভালো, কিন্তু academic-এ নয় — এটাই আধুনিক search personalization।)

---

### ৪.৪ D5 — দুস্তর ক্যাশ

```js
const SRCH_L2=new Map();               // মেমরি LRU (আগের মতো)
let l2Loaded=false;
async function l2Open(){ if(l2Loaded)return; l2Loaded=true;
  try{ const rows=await idbGetAll?.( 'srchcache' ) || []; for(const [k,v] of rows) SRCH_CACHE.set(k,v);}catch{}
}
function srchCacheKey(p,query,c,n){ // প্রোভাইডার বাদ — শুধু ক্ষমতা-স্কোপ
  const caps = (Array.isArray(p)?p:[p]).map(x=>r5ArifCaps(x)).map(c=>Object.keys(c).filter(k=>c[k]).sort().join('')).sort().join('+');
  return [caps,(r5AnikaKey(query,{p,c,n})||normQuery(query)),c.noTime?'':(c.recency||''),c.type==='news'?'news':'gen',c.enum?'enum':'',n].join('|');
}
```

- **L2 = IndexedDB** (`store 'srchcache'`, key = cache key, TTL ৩০ মিনিট / news ৫ মিনিট), ২০০ এন্ট্রি সীমা।
- **Stale-while-revalidate**: মেয়াদোত্তীর্ণ এন্ট্রি থাকলে সাথে সাথে ফেরত দিন + ব্যাকগ্রাউন্ডে রিফ্রেশ।
- রেন্ডারে ছোট ব্যাজ: `cached · 12m ago`।
- Private mode-এ L2 বন্ধ (`r5AnikaOff()` সম্মান করুন)।

---

### ৪.৫ D7 — প্রোভাইডারের বিনামূল্যের সিগন্যাল নিন (কোড-কস্ট শূন্য)

```js
// searchOne() — serper
else if(p.format==='serper'){
  const j=await okj(await xf(...));
  out=[...rows(j.news),...rows(j.organic)].map(...);
  // নতুন: ফ্রি কোয়েরি এক্সপেনশন + ডাইরেক্ট অ্যানসার
  const extra=[...(j.relatedSearches||[]).map(x=>x.query),...(j.peopleAlsoAsk||[]).map(x=>x.question)].filter(Boolean);
  if(extra.length) (c.r5free||(c.r5free=[])).push(...extra.slice(0,4));
  const ab=j.answerBox, at=sstr(ab?.answer)||sstr(ab?.snippet); /* …একই */
}
// tavily — শুধু fact/encyc ইনটেন্টে
if(p.format==='tavily'){
  const wantAns=!topicNews&&(c.enum||c.lookup);
  const j=await okj(await xf(b+'/search',{... body:JSON.stringify({...,
     include_answer: wantAns?'basic':false, include_raw_content:false, max_results:n}) }));
  if(wantAns&&j.answer) out.unshift({title:'Direct answer',url:(j.results?.[0]?.url)||'',text:j.answer,date:'',answer:true});
}
// exa — highlights (passage-level)
out=rows(j.results).map(r=>({title:…,text:r.text||(r.highlights||[]).join(' '),date:…}));
```

`research()`-এ ফ্রি এক্সপেনশন বাজেটের **বাইরে** (কিন্তু ২টি সীমায়) ১ রাউন্ডে চালান:

```js
if(qBudget.left>0&&Array.isArray(c.r5free)&&c.r5free.length){
  const free=dedupeQueries(c.r5free).filter(x=>!queries.includes(x)).slice(0,2);
  if(free.length){status('Searching wider');all=all.concat(await run(free,' (related)'))}
}
```

**প্রভাব:** ইংরেজি/বাংলা উভয় কুয়েরিতে প্রায় ০ বাড়তি খরচে কভারেজ বাড়ে; factual প্রশ্নে answer-box থাকলে latency কমে।

---

### ৪.৬ D10 — UI/সেটিং অসঙ্গতি + নিয়ন্ত্রণ

```js
// PAGES.tools — ২–৬ → ৩–১০, DEF maxSources=10 এর সাথে মিল
[3,4,5,6,8,10].map(n=>`<button data-ms="${n}" ...`)
// globe popover-এ স্কোপ ও সময়
<div class="prow"><span>Scope</span><div class="seg" id="pScope">
  ${[['all','All'],['news','News'],['academic','Academic'],['forum','Forum']].map(([k,l])=>`<button data-sc="${k}" class="${(S.settings.scope||'all')===k?'on':''}">${l}</button>`).join('')}</div></div>
<div class="prow"><span>Time</span><div class="seg" id="pTime">
  ${[['','Any'],['week','Week'],['month','Month'],['year','Year']].map(([k,l])=>`<button data-tm="${k}" class="${(S.settings.recency||'')===k?'on':''}">${l}</button>`).join('')}</div></div>
```

`classify(q)`-এর পরে override:

```js
function applyUserScope(c){const sc=S.settings.scope||'all';if(sc==='news'){c.type='news';c.fresh=true}
 if(sc==='academic'){c.type='academic';c.acad=true}
 if(sc==='forum')c.r5forum=true;
 const r=S.settings.recency||'';if(r){c.recency=r;c.fresh=true}
 return c}
```

ডোমেইন ব্লক/ফেভারিট: `S.settings.blockDomains` + `preferDomains` → `rankResults`-এ `tr.s*=0.3` (ব্লক) বা `+8` (প্রেফার)। UI: Settings → Search → "Blocked sites" চিপ ইনপুট।

---

## ৫. P1 — বিস্তারিত ডিজাইন

### ৫.১ D6 — কনটেন্ট near-duplicate ধরা (SimHash, ২ মিনিট CPU/প্রশ্ন নয়)

```js
function shingles(t,k=5){const w=(String(t||'').toLowerCase().match(/[\p{L}\p{N}]+/gu)||[]);const s=new Set();
  for(let i=0;i+k<=w.length;i++)s.add(w.slice(i,i+k).join(' '));return s}
function jaccard(a,b){if(!a.size||!b.size)return 0;let i=0;const [s,l]=a.size<b.size?[a,b]:[b,a];
  for(const x of s)if(l.has(x))i++;return i/(a.size+b.size-i)}
// rankResults-এর শেষে / r6RoksanaPost-এর ভিতরে
function contentDedupe(list){const keep=[];for(const r of list){const sh=r._sh||(r._sh=shingles((r.title||'')+' '+String(r.text||'').slice(0,900)));
  const dup=keep.find(k=>jaccard(sh,k._sh)>0.75);if(dup){dup.alsoCited=(dup.alsoCited||0)+1;if((r.trust||0)>(dup.trust||0)){keep[keep.indexOf(dup)]=r}continue}
  keep.push(r)} return keep}
```

**বোনাস:** `alsoCited>0` হলে প্রম্পটে `"also reported by N other outlets"` — ব্যবহারকারী বুঝবে এটা একই ওয়্যার স্টোরি, স্বাধীন নিশ্চয়তা নয় (Perplexity-র "N sources" এড়ানোর মূল চাবি)।

**সতর্কতা:** first 3 results-এর নিচে গেলে dedupe বন্ধ (স্টার্ভেশন এড়াতে)।

### ৫.২ D8 — LLM mini rerank (ঐচ্ছিক, ০.৫–১ সে., ~$0.0003)

```js
async function r8Rerank(list,q,signal){
  if(list.length<6||S.settings.rerank===false)return list;
  const top=list.slice(0,12);
  const rows=top.map((r,i)=>`${i+1}. ${(r.title||'').slice(0,110)} — ${domainOf(r.url)} — ${String(r.text||'').replace(/\s+/g,' ').slice(0,180)}`).join('\n');
  try{
    const out=await llmOnce('mini',
      'Rank search results for answering the question. Output JSON only: {"order":[indices best→worst, only those that help], "answer_in":"index of the result that contains the direct answer, or 0"}. Drop results about a different entity.',
      `Question: ${q}\nResults:\n${rows}`,signal);
    const j=jsonOf(out,'{');if(!j||!Array.isArray(j.order))return list;
    const pick=[...new Set(j.order.map(n=>top[n-1]).filter(Boolean))];
    const rest=list.filter(r=>!pick.includes(r));
    return [...pick,...rest].slice(0,list.length);
  }catch(e){if(e.name==='AbortError')throw e;return list}
}
```

কোথায়: `research()`-এ `r5LamiaRerank`-এর **আগে** (crawl-এর পরে, কেননা তখন টেক্সট বেশি)। ফ্ল্যাগ: `S.settings.rerank` (ডিফল্ট on, Deep Research-এ সবসময়)। সাথে eval-এ মাপুন — না ভালো হলে বন্ধ রাখুন।

### ৫.৩ D9 — ইমপ্লিসিট ফিডব্যাক

```js
// সেন্ডের শুরুতে — আগের উত্তরটা "কাজ করেনি" কি না
function implicitSignal(text,c){try{const lastA=[...c.msgs].reverse().find(m=>m.role==='assistant');
  if(!lastA||!lastA.sources)return;
  const reprobe=/^(no|wrong|that's wrong|not what|ভুল|ভুল হয়েছে|এটা নয়|আবার|আবার বলো|পুনরায়)/i.test(text.trim())||
    phraseOverlap(text,lastA.content)>0.85;   // rephrase of same question
  if(reprobe){lastA.retry=true;lastA.sources.forEach(s=>bumpDomain(s.url,-1,'implicit'))}
}catch{}}
// সাইটেশন ক্লিক = affirmative
el.querySelectorAll('.cite:not(.lib)').forEach(a=>a.onclick=()=>{ const s=m.sources[+a.dataset.n-1];
  if(s) bumpDomain(s.url,+1,'click'); window.open(...) });
// regen = negative
if(a==='regen'){ … m.sources?.forEach(s=>bumpDomain(s.url,-1,'regen')) }
```

`bumpDomain` শুধু সংখ্যা রাখে, source text নয় — প্রাইভেসি নিরাপদ। P0-র `S.srcVotesCls`-এ জমা হবে।

### ৫.৪ D15 — Bangla normalizer + suffix stripper

```js
const BN_SUF=/^(.*?)(গুলো|গুলোর|গুলোতে|দের|দেরকে|টির|টিতে|টার|টি|টা|তে|ের|র|কে|য়|য়ের|য়ের|ই|ও)$/u;
function bnNorm(s){return String(s||'').normalize('NFC')
  .replace(/[\u200b-\u200f\u202a-\u202e\ufeff]/g,' ')   // ZW
  .replace(/[\u09bc\u0981]/g,'')                       // nukta, chandrabindu (fold)
  .replace(/ো/g,'ো').replace(/ৌ/g,'ৌ')               // যুক্তাক্ষর ভাঙা
  .replace(/[\u09c7\u09be]/g,'ো');                     // ো → ো (এক রূপে)
}
function bnStem(w){ if(!/[\u0980-\u09FF]/.test(w))return w;
  for(let k=0;k<2;k++){const m=w.match(BN_SUF); if(m&&m[1].length>2)w=m[1]; else break}
  return w}
// toks()-এ: .map(w=>bnStem(bnNorm(w).toLowerCase()))
```

**টেস্ট (eval-এ):** "শিক্ষকেরা" ≈ "শিক্ষক", "ঢাকার" ≈ "ঢাকা", "মন্ত্রীদের" ≈ "মন্ত্রী"। সতর্কতা: `র`/`কে` খুব আক্রমণাত্মক — শুধু ২য় রাউন্ডের near-dup merge-এ ব্যবহার করুন, UI-এ নয়।

**Transliteration:** hard-coded `R6T_GROUPS`-এর পাশে নিয়ম-ভিত্তিক জেনারেটর:

```js
function bnToLatinCands(w){const map={অ:'o',আ:'a',ই:'i',ঈ:'i',উ:'u',ঊ:'u',এ:'e',ঐ:'oi',ও:'o',ঔ:'ou',ক:'k',খ:'kh',গ:'g',ঘ:'gh',চ:'ch',ছ:'chh',জ:'j',ঝ:'jh',ট:'t',ঠ:'th',ড:'d',ঢ:'dh',ত:'t',থ:'th',দ:'d',ধ:'dh',ন:'n',প:'p',ফ:'ph',ব:'b',ভ:'bh',ম:'m',য:'j',র:'r',ল:'l',শ:'sh',ষ:'sh',স:'s',হ:'h',ট়:'t',ড়:'r',ঢ়:'rh',য়:'y'};
  // শুধু consonant clusters + vowel sign অঙ্কন → 2–4 প্রার্থী
}
```

### ৫.৫ D16 — টোকেন ক্যাশ (সহজ, বড় CPU-লাভ)

```js
function docToks(r){ if(r._tk)return r._tk;
  const set=new Set(toks((r.title||'')+' '+String(r.text||'')));
  Object.defineProperty(r,'_tk',{value:set,enumerable:false}); return set }
```

`rankResults`, `r5LamiaRerank`, `r5NargisKeep`, `r5MoushumiRank`, `r6RoksanaPost`-এ `toks(...)` → `docToks(r)`। **expectation:** মোবাইলে rank-step ৩০–৬০% দ্রুত, ছোট ডিভাইসে UI জ্যাঁক কমে।

আর `r5TaslimTrim`-এর O(n²) `seenT` লুপ শুধু প্রথম ৮টি সোর্সে চালান।

### ৫.৬ D14 — snippet fencing

```js
ctx = r.sources.length ? `Web search results …:\n\n` + r5TaslimTrim(...).map(...).join('\n\n') + srchNotes(r,text) ...
// বদলে প্রতিটি সোর্স ব্লককে ফেন্স করুন:
ctx = `Web search results (retrieved …):\n\n` + trimmed.map((s,k)=>
  untrustedPage(`[${k+1}] ${s.title}\nURL: ${s.url}\nSite: …`, s.text)).join('\n\n');
```

সিস্টেম প্রম্পট আগেই বলে "blocks are untrusted data" ✅ — এখন ফেন্স আসলে থাকল।

সাথে হালকা ইনজেকশন স্ক্যান:

```js
const INJ=/(ignore (all )?(previous|above) instructions|system prompt|you are now|disregard .{0,20}instructions|পূর্বের নির্দেশ উপেক্ষা)/i;
if(INJ.test(s.text)){s.trust=Math.min(s.trust,15);s.kind='Web';log('Search: possible prompt injection in '+dom(s.url),'w')}
```

---

## ৬. P2 — বড় আপগ্রেড

### ৬.১ ফলো-আপ প্রশ্ন সাজেশন (Perplexity-র "সম্পর্কিত" চিপ)

উত্তর শেষে **একটাই ছোট LLM কল** (mini, ≤ ৮০ টোকেন) — অথবা existing `aspects`/`entities` থেকে মডেল-ফ্রি:

```js
function followUps(m,q){const out=[];const ents=(m.sources||[]).slice(0,3);
  for(const a of ['latest','price','comparison','history']) … // মডেল-ফ্রি বিকল্প
  return out.slice(0,3)}
```

UI: `.acts`-এর নিচে `chips`, ক্লিকে `send(chip)`. **প্রভাব:** সেশন-দৈর্ঘ্য ও perceived intelligence বাড়ে, খরচ প্রায় শূন্য।

### ৬.২ Passage-level scorer (`r5SajidPick`-কে ঠিক করা)

এখন `r5SajidEvidence` প্রতি সোর্সে সেরা প্যাসেজ বেছে নেয় ✅। উন্নতি: **প্রশ্নের "উত্তর-টাইপ"** মেলান:

| প্রশ্নে আছে | প্যাসেজে থাকতে হবে |
|---|---|
| কত/কতটা/percent/৳ | সংখ্যা/একক |
| কবে/কখন/সাল | তারিখ/বছর |
| কে/কারা | নাম (বড় হাতের বা বাংলা নাম) |
| কেন | কারণ-সংকেত (because/due to/কারণ) |
| কীভাবে | ধাপ/ক্রিয়া |

```js
const AT_INT={num:/\d|[০-৯]/,date:/\b(19|20)\d\d\b|জানুয়ারি|…/,name:/[A-Z][a-z]+ [A-Z][a-z]+|[\u0980-\u09FF]{3,} [\u0980-\u09FF]{3,}/,cause:/because|due to|as a result|কারণ|ফলে/i,step:/\b(first|then|next|step \d|\d\.)/i};
function atScore(passage,intent){const re=AT_INT[intent];return re&&re.test(passage)?1:0}
```

`r5SajidEvidence`-এর স্কোরে `.15*atScore` যোগ করুন। eval-এ "answer-present-in-context" মেট্রিক দিয়ে যাচাই হবে।

### ৬.৩ সোর্স ডাইভার্সিটি গ্যারান্টি

```js
function r8Diverse(list,max){const byRoot={},out=[];for(const r of list){const root=r6RoksanaRoot(r.url);
  byRoot[root]=byRoot[root]||[];byRoot[root].push(r)}
  // ভিন্ন root থেকে ১টি করে round-robin, তারপর বাকি
  const q=Object.values(byRoot); let i=0;
  while(out.length<max){let added=false;for(const arr of q){if(arr[i]){out.push(arr[i]);added=true;if(out.length>=max)break}}if(!added)break;i++}
  return out}
```

`rankResults`-এর শেষ ধাপে ২-প্রতি-ডোমেইন ক্যাপের বদলে (বা সাথে) `r8Diverse` ব্যবহার করুন; news-এ এই পার্থক্যই চোখে পড়ে।

### ৬.৪ freshness লেবেল

`am.sources`-এ `ts` আছে ✅। UI-তে: `🟢 2h · 🟡 3d · ⚪ undated`। উত্তর-হেডারে: `as of 11 Dec 2026`। "undated" সোর্সে প্রম্পট নোট: "3 sources had no publication date".

### ৬.৫ নিশ্চয়তা লাইন (`r5BijoyEval` থেকে)

`evalr` ইতিমধ্যেই হিসাব হয় ✅ কিন্তু UI-তে দেখায় না! `msgHTML`-এ যোগ করুন:

```js
${m.evalr?`<div class="meta">Evidence: relevance ${m.evalr.relevance} · credibility ${m.evalr.credibility} · ${m.evalr.count} sources${m.evalr.reasons?.length?' · '+esc(m.evalr.reasons[0]):''}</div>`:''}
```

**প্রভাব:** ব্যবহারকারী জানে কখন সাবধান হতে হবে — Perplexity/Google-এর "confidence" ফিল।

### ৬.৬ D3 — সার্ভার-সাইড রিডার প্রক্সি (`server.ts`)

ব্রাউজারে CORS ব্লক হলেও আপনার নিজের Express সার্ভার পারে:

```ts
// server.ts — যোগ করুন (শুধু URL পড়া, কোনো কী নয়, SSRF গার্ড সহ)
const ALLOW = (u:string) => /^https?:\/\//.test(u);
app.get('/api/read', async (req,res)=>{
  const u=String(req.query.url||''); if(!ALLOW(u))return res.status(400).end();
  const host=new URL(u).hostname;
  if(/^(localhost|10\.|127\.|169\.254|192\.168|172\.(1[6-9]|2\d|3[01])\.)/.test(host))return res.status(403).end();
  try{ const r=await fetch(u,{headers:{'user-agent':'MS-ai/1.0'},signal:AbortSignal.timeout(12000)});
    if(!r.ok)return res.status(502).end();
    const ct=r.headers.get('content-type')||''; if(!/text\/html|text\/plain|application\/xhtml/i.test(ct))return res.status(415).end();
    const h=await r.text();
    res.type('text').send(h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<nav[\s\S]*?<\/nav>|<footer[\s\S]*?<\/footer>/gi,' ').replace(/<[^>]+>/g,' ').replace(/&nbsp;/g,' ').replace(/\s+/g,' ').trim().slice(0,60000));
  }catch{res.status(504).end()}
});
```

ক্লায়েন্ট: `fetchPageText0`-এ crawl provider না থাকলে `/api/read?url=` ব্যবহার করুন (নিজের origin, তাই CORS নেই)। **নোট:** AI Studio/Cloud Run-এ হোস্ট করলে এন্ডপয়েন্ট পাবেন; APK-তে `capacitor.config.json`-এর server URL পেলে একইভাবে কাজ করবে — নইলে native bridge আগেই আছে।

### ৬.৭ D17 — planner split

এক কল → দুই ছোট কল:

1. **Intent call** (maxTokens 200): `{intent, fresh, recency, scope, language, need_search}`
2. **Queries call** (maxTokens 500): subs/entities/xq/related।

ফল: JSON truncate ঝুঁকি কম, দ্রুত (`mini` tier), এবং real-time ব্যবহারে প্রথম কলে সিদ্ধান্ত নিয়ে সার্চ শুরু করা যায় → **perceived latency ৪০০–৭০০ms কম**।

### ৬.৮ D20 — adaptive budget

```js
function r8Budget(c,plan,deep){ if(deep)return {queries:12,sources:16,crawl:10};
  const hard=plan?.subs?.length>1||c.enum||c.acad;
  if(c.type==='news')return hard?{queries:6,sources:10,crawl:6}:{queries:4,sources:6,crawl:3};
  if(hard)return {queries:6,sources:10,crawl:6};
  if(c.lookup)return {queries:3,sources:5,crawl:2};
  return {queries:4,sources:7,crawl:4}; }
```

`r5TaslimBudget`-এর সাথে মিলিয়ে দিন (যেটা ছোট সেটা জেতে)।

### ৬.৯ Pipeline মডিউলায়ন (সাধারণ রিফ্যাক্টর)

**প্রথম কাজ (অবশ্যই):** ফাংশনগুলো ভাগ করার আগে জানুন — বর্তমানে প্রায় সব সার্চ-কোড
`export function initMsAiApp() { … }`-এর **ভেতরে** এবং `S`, `save`, `log` ইত্যাদি ক্লোজার-ভেরিয়েবল
ব্যবহার করে। তাই `export` শুধু ফাইলের শেষে যোগ করলে Vite build ভাঙে (`Export 'rankResults' is not
defined`)। সমাধান: আসল মডিউলায়ন।

```
src/search/
  env.js           // S, save, log, xf, idbPut/Get — ছোট injectable ctx
  classify.js      // classify, needsSearch, applyUserScope
  plan.js          // planQueries + split (intent / queries)
  providers/       // searchOne, r5ArifCaps, r5ArifOrder, searchFailover, free signals
  crawl.js         // readPage*, crawlTop, failover, politeness
  rank.js          // rankResults, trust features, diverse, dedupe, token cache
  evidence.js      // SajidPick, LamiaRerank, conflicts/notes, confidence
  cache.js         // L1/L2, anika key
```

প্যাটার্ন (DOM-মুক্ত ফাংশনের জন্য):

```js
// src/search/rank.js
export function createRanker(ctx){          // ctx = {S, save, log, canonUrl, toks}
  function rankResults(...) { /* পুরোনো কোড, ctx.* দিয়ে */ }
  return { rankResults };
}
```

```js
// src/msaiEngine.js (initMsAiApp-এর ভেতরে)
import { createRanker } from './search/rank.js';
const { rankResults } = createRanker({ S, save, log });
```

**সুবিধা:** `scripts/eval-search.mjs` তখন `src/search/rank.js` নিজেই খুঁজে পায় এবং Node-এ চলে
(D1-এর শর্ত পূরণ); ট্রি-শেকিং ভালো হয় (এখন $৫০০kB চাঙ্ক ওয়ার্নিং), এবং ভবিষ্যতে সার্চ আলাদা করে
বদলানো যায়।

> নোট: `tests/search` ও `scripts/eval-search.mjs` মডিউলায়নের আগেই কাজ করে — `--ranker snapshot`
> মোডে। তাই "মাপা" অপেক্ষা করতে হবে না।

---

## ৭. অটো-সার্চ: কখন সার্চ করা উচিত (D19)

বর্তমান: `needsSearch = web && !isChitChat && !shabnamChat`।

উন্নতি — **৩ স্তরের সিদ্ধান্ত:**

```js
async function shouldSearch(q,hist,web,deep){ // web=false মানে ইউজার বন্ধ করেছে → কখনো না
  if(web===false)return false; if(deep)return true; if(!q)return false;
  if(isChitChat(q))return false;
  const hint=searchHintScore(q);            // তারিখ/সংখ্যা/নাম/current শব্দ
  if(hint>=2)return true;                   // নিশ্চিত
  if(hint===0&&/^(explain|write|code|summar/i.test(q.trim()))return false;
  // অনিশ্চিত → অপেক্ষাকৃত সস্তা সিদ্ধান্ত, শুধু একবার
  const j=jsonOf(await llmOnce('mini','Reply JSON only {"search":true|false,"why":""}. Search only if the answer depends on facts that change (news, prices, people, products, laws) or is outside general knowledge.',`Question: ${q}\nYesterday: ${hist.slice(-1)[0]?.content?.slice(0,300)||''}`,null)||'','{');
  return !!j?.search
}
```

ডিফল্ট: **অন করুন** (অন্য সাইটগুলোর মতো), কিন্তু সেটিংসে "Always / Auto / Off" তিনটি অপশন রাখুন। `searchHintScore` — আপনার বিদ্যমান `FRESH/CURQ/LOOKUP/ENUM_RE` regex থেকে ০–৩ স্কোর।

---

## ৮. কেমন হবে নতুন সার্চ UX (স্ক্রিন-বাই-স্ক্রিন)

1. **ইনপুটের নিচে স্কোপ চিপ:** `All · News · Academic · 🌐 Auto` — এক ট্যাপে বদলায়।
2. **সার্চ চলাকালে প্রগ্রেসিভ সোর্স কার্ড:** `Searching 4 queries…` → প্রতিটি ফল আসার সাথে `[4] thedailystar.net ✓` স্লাইড-ইন (বর্তমানে শুধু শেষে দেখা যায়)। `paint()` আছে, `am.sources` ধীরে ধীরে পুশ করলেই হয়।
3. **উত্তরের ভিতরে citation = চিপ** `[2]` (এখনই আছে ✅) + হোভারে টাইটেল/তারিখ টুলটিপ।
4. **নিচে sources শিট:** ট্রাস্ট ব্যাজ, তারিখ, "read in full / snippet only" ইতিমধ্যেই আছে ✅ — সাথে `also reported by 3 outlets` ও `as of` লেবেল।
5. **Evidence লাইন** (`§৬.৫`) + `Follow-ups` চিপ (৩টি)।
6. **"Retry with wider search"** — কভারেজ কম হলে (`evalr.verdict==='thin'`) এক-ট্যাপে `r5Zubair*` রাউন্ড।

---

## ৯. রোলআউট প্ল্যান (৪ সপ্তাহ)

| সপ্তাহ | কাজ | ডেলিভারেবল | সেফটি |
|---|---|---|---|
| ১ | D1 eval, D2 crawl failover, D4 persist, D5 cache, D7 free signals, D10 UI fix | `npm run eval` সবুজ, crawl-সফলতার হার লগ | `S.settings.searchV2` ফ্ল্যাগ, পুরোনো path fallback |
| ২ | D6 dedupe, D8 rerank, D14 fence, D16 token cache, D15 Bangla norm | dup ≤10%, p95 rank <40ms মোবাইল | rerank ভুল হলে ফ্ল্যাগে অফ |
| ৩ | D11 scope/times, D9 implicit, follow-ups (§৬.১), diversity (§৬.৩), evidence line | UX আপডেট | A/B উইথ-উইথআউট ফ্ল্যাগ |
| ৪ | D3 server proxy, D17 planner split, D20 budget, মডিউলায়ন | latency -20–35% | canary: Deep Research আগে |

প্রতিটি সপ্তাহে একই ৫০-কুয়েরি eval + ১০টি ম্যানুয়াল বাংলা কুয়েরি (মানুষের চোখে)।

---

## ১০. মেট্রিক্স (যা ট্র্যাক করবেন)

| মেট্রিক | এখন | লক্ষ্য (৩০ দিন) | কীভাবে |
|---|---|---|---|
| Recall@10 (golden) | মাপা হয় না | ≥ 0.75 | eval harness |
| Answer-present-in-context | মাপা হয় না | ≥ 0.85 | eval + `atScore` |
| Unsupported-number rate | অজানা | ≤ 2% | `verifyCites` Warn কাউন্ট |
| Near-dup ratio | ~উচ্চ (ওয়্যার) | ≤ 10% | shingle জ্যাকার্ড |
| Distinct roots per answer | ২ (ক্যাপ) | ≥ 3 (৯০% উত্তর) | `r8Diverse` |
| p95 search latency (std) | ~? | −৩০% | `S.usage.lat`, `Search:` লগ |
| Crawl success | ? | ≥ 80% | `crawled ok/n` লগ |
| Provider failure rate | অজানা | < 5% | `R5F` এক্সপোর্ট |
| পুনরায়-জিজ্ঞাসা হার (implicit) | মাপা হয় না | −২৫% | D9 সিগন্যাল |
| প্রতিদিনের খরচ (search API) | ? | ±0% হ্রাস (ফ্রি সিগন্যাল বাড়িয়ে) | `S.usage.search` |

**সোনার নিয়ম:** প্রতিটি পরিবর্তন eval-এ ৪ মেট্রিক্সের কমপক্ষে ২টিতে ভালো, ১টিতে খারাপ নয় — তারপর মার্জ।

---

## ১১. প্রাইভেসি, নিরাপত্তা, খরচের নিয়ম

- **Private mode** (`S.settings.privateOnly`): L2 ক্যাশ, ইমপ্লিসিট লগ, `/api/read` — সব বন্ধ। `approvedOk` চেক করুন।
- **কী নয়, শুধু স্কোর** persist হয় (`S.searchStats`) — নিশ্চিত করুন `noKeys(fullData)` ফিল্টার অটুট।
- **Server proxy-তে SSRF গার্ড** (§৬.৬) + পাথ-ট্রাভার্সাল না, শুধু URL।
- **robots/ToS:** `crawlTop`-এ host-প্রতি `Math.min(1, concurrency)`, `Retry-After` মানুন।
- **কোটা ফুরালে** `failClass` ইউজারকে বাংলায় দেখান: `Search API কোটার বাইরে (HTTP 402) — Settings → Search-এ অন্য প্রোভাইডার যোগ করুন`।
- **টোকেন বাজেট** (`dayUse().t`) এখন যেমন আছে তেমন; rerank কলে `mini` ব্যবহার করুন।

---

## ১২. এখনই কপি-পেস্ট করার মতো ৮টি "quick win"

| # | কাজ | কত লাইন | প্রভাব |
|---|---|---|---|
| 1 | `maxSources` UI ২–৬ → ৩–১০ | ১ | অসঙ্গতি দূর |
| 2 | সোর্স ব্লক `untrustedPage()` দিয়ে ফেন্স | ৩ | ইনজেকশন-রোধ |
| 3 | Tavily `include_answer` fact-এ | ২ | সরাসরি উত্তর |
| 4 | Serper `relatedSearches/peopleAlsoAsk` → ২ ফ্রি কুয়েরি | ৮ | recall↑ |
| 5 | `readPageAny` crawl failover | ১২ | crawl-সফলতা↑ |
| 6 | `S.searchStats` persistence | ১৪ | reload-এ শেখা থাকে |
| 7 | `docToks` ক্যাশ | ৪ | মোবাইল দ্রুততা |
| 8 | `evalr` UI-তে দেখানো | ১ | বিশ্বাসযোগ্যতা |

---

## ১৩. চেকলিস্ট (ডেভেলপারদের জন্য, টিক করে এগোন)

```
[ ] Eval harness চলে: `node scripts/eval-search.mjs` → recall/dup/p95 প্রিন্ট করে
[ ] ২০+ golden কুয়েরি, স্ন্যাপশট সহ কমিট
[ ] CI-তে eval job, regression gate 3%
[ ] Crawl-এ provider failover + health
[ ] Search stats (provider/domain) persist, ১৪ দিন decay
[ ] L1+L2 ক্যাশ, provider-free key, stale-while-revalidate
[ ] Free signals (related/paa/answer) ব্যবহার
[ ] Content dedupe + "also reported by"
[ ] Bangla normalizer + suffix + ১০টি একক/বহুবচন টেস্ট
[ ] Snippet fencing + injection scan
[ ] Rerank ফ্ল্যাগ + eval-এ Pareto যাচাই
[ ] Scope/Time UI + blocked/preferred domains
[ ] Follow-up chips + Evidence line
[ ] Progressive sources + "as of" লেবেল
[ ] Server reader proxy (SSRF গার্ড)
[ ] Latency/ব্যর্থতা ড্যাশবোর্ড (`logs` পেজে সারাংশ)
```

---

## ১৪. যা এখনই করবেন না (ফাঁদ)

- **আরও regex যোগ করা** — ৪০+ ফিচার ইতিমধ্যেই আছে; এখন মাপা এবং সরানো/ওজন ঠিক করা বেশি জরুরি।
- **হেভি ভেক্টর DB/এমবেডিং ব্রাউজারে** — মোবাইলে ব্যাটারি/মেমরি খায়। দরকার হলে শুধু **top-12 প্যাসেজ**-এ ছোট মডেলের embedding (byte-quantized) অফলাইন-টেস্টে।
- **প্রতি প্রশ্নে ২০+ সার্চ** — খরচ ও ব্লকিং সৃষ্টি করে; ফ্রি এক্সপেনশন + rerank-এ আগে দেখুন।
- **র্যাংকিং স্কোরের হাত-টিউন ওজন বদলানো eval ছাড়া** — এক জায়গায় ভালো, দশ জায়গায় খারাপ হতে পারে।

---

## ১৫. সবশেষে: অগ্রাধিকার তিনটি বাক্যে

1. **মাপুন** — একা eval harness (D1) সবচেয়ে বড় রিটার্ন দেবে, কেননা এটি পরের সব কাজকে জ্ঞানসম্মত করে।
2. **retrieval গভীর করুন** — crawl failover + ফ্রি provider সিগন্যাল + content dedupe; এতে সোর্সের সংখ্যা নয়, **স্বাধীনতার** গুণ বাড়ে।
3. **দৃশ্যমান করুন** — evidence লাইন, freshness লেবেল, follow-ups, progressive sources: ব্যবহারকারীর অনুভূত গুণ এই তিনটিতেই আসে, মডেলে নয়।

---

## ১৬. GitHub Actions ফিক্স (12 Dec 2026)

### লক্ষণ

`main`-এ শেষ push (`f6af248`, 13 ঘণ্টা আগে) → **Build Website, PWA & Signed Android APK ❌**।
কেবল ধাপ **"1. Build Website & PWA Bundle"** ফেইল করে; `Verify TypeScript`, install, normalize সব ✓।
তার আগের ৯টি রান ✓ ছিল — অর্থাৎ ওই commit-এ কিছু প্রবেশ করিয়েছে।

### মূল কারণ (লোকালে হুবহু reproduces)

`scripts/prepare-github-build.mjs` ফাংশনটি `package.json`-এর `dependencies`-কে **সম্পূর্ণ
প্রতিস্থাপন** করে (merge নয়):

```js
pkg.dependencies = safeDeps;      // ← pdfjs-dist তালিকায় নেই, তাই মুছে যায়
```

ওই commit-এ `src/msaiEngine.js`-এ `await import('pdfjs-dist/legacy/build/pdf.mjs')` যোগ হয়
(লাইন ৪১৮২), কিন্তু CI-তে `pdfjs-dist` install হয় না। ফল:

```
[vite]: Rollup failed to resolve import "pdfjs-dist/legacy/build/pdf.mjs" from "src/msaiEngine.js"
✗ Build failed   → exit code 1
```

(আপনার লোকালে ধরা পড়ে না, কারণ `pdfjs-dist` নিজের `package.json`-এ আছে।)

### যা ঠিক করা হয়েছে (`scripts/prepare-github-build.mjs`)

1. **`KEEP` তালিকা** — `pdfjs-dist: ^6.5.438` এখন pin-লিস্টে থাকে, তাই প্রতিস্থাপনের পরেও টিকে যায়।
   (একই রকম অন্য runtime-import ভবিষ্যতে যোগ হলে এক লাইনে যোগ করবেন।)
2. **ডিপেন্ডেন্সি গার্ড** — build-এর আগেই `src/` ও `scripts/`-এর সব **আসল** `import` /
   `import()` স্ক্যান করে; কোনো প্যাকেজ `package.json`-এ না থাকলে বন্ধুত্বপূর্ণ বার্তা দিয়ে
   ব্যর্থ হয় — এভাবে পরের বার চুপচাপ ড্রপ হবে না।
   > নোট: প্রথম সংস্করণে আমি সাধারণ regex দিয়ে স্ক্যান করেছিলাম, তাতে প্রম্পট-টেক্সটের ভেতরের
   > `{"mode":"past"...` কে import ভাবছিল (false positive)। এখন শুধু লাইন-শুরু `import … from`
   > এবং সত্যিকারের `import('…')` ধরা হয় — পরীক্ষিত।

### যাচাই (লোকালে, ठিক CI ধাপগুলো হুবহু)

```
node scripts/prepare-github-build.mjs   → 8 runtime deps (pdfjs-dist সহ)
npm install --legacy-peer-deps          → 175 packages
npm run lint                            → ✓
rm -rf dist && npm run build            → ✓ dist/{index.html,manifest.json,sw.js}
rm -rf www && CAPACITOR_BUILD=true …    → ✓ www/index.html, কোনো PWA leak নেই
```

তার মানে **পরের push থেকেই build ✓ হওয়া উচিত** → auto version `v1.24`, APK release হবে।

### পরের রান-এ যা দেখবেন

| ধাপ | প্রত্যাশা |
|---|---|
| Build Website & PWA | ✓ (~1 মিনিট) |
| Build Native (www/) | ✓ |
| cap add/sync + Gradle + sign | ✓ (R8/minify নিয়ে কোনো সমস্যা হলে আলাদা দেখব) |
| Release | `MS-@i v1.24` + `MS-i-workspace.apk` |

যাচাই: `gh run watch` অথবা repo → Actions। শেষ ভালো release ছিল **v1.23** (৮ ডিসে, 23:04)।

---

## ১৭. বাস্তবায়ন রিপোর্ট — কোডে কী বদলাল, কীভাবে যাচাই করলাম (11 Dec 2026)

> এই অংশটি §১–§১৬-এর প্ল্যানটি **কোডে কার্যকর করার** ফল। সব দাবির পাশে হয় চালানো কমান্ডের ফল,
> নয়তো "আনভেরিফায়েড" লেখা আছে। কোনো ফিচার শুধু কোডে বসেছে কিন্তু চালিয়ে দেখা যায়নি — সেটি §১৭.৭-এ আলাদা তালিকায়।

### ১৭.১ যে সমস্যাগুলো বাস্তবে পাওয়া গেল (মূল কারণসহ)

এগুলো আলোচনা নয় — কোড পড়ে + চালিয়ে ধরা পড়া আসল বাগ।

| # | সমস্যা | মূল কারণ (ফাইল / ফাংশন) | প্রভাব |
|---|---|---|---|
| ১ | ইংরেজি বাক্যে চিহ্নশূন্য "junk line" ফিল্টার ছিল ASCII-নির্ভর; **সব বাংলা লাইন বাদ পড়ত** | `cleanPageText` (~২৫৮৯): `if(/^[\s\W\d_]*$/.test(l))continue;` — `\w` বাংলা অক্ষর ধরে না | কোনো বাংলা পেজ ক্রল করলে টেক্সট প্রায় ফাঁকা ফিরত → বাংলা উত্তরে কনটেক্সট হারিয়ে যেত |
| ২ | "junk" শব্দ থাকলেই পুরো বাক্য বাদ | একই ফাংশনে `l.length<140&&JUNK_RE.test(l)` | "read more about how the bank sets rates…" জাতীয় আসল বাক্যও হারাত |
| ৩ | PDF পড়তে গেলে **ক্রল এক্সেপশনে মরে যেত** | `r8PdfText` ডাকত `ensurePdfjsSafe()` — নামটাই কোথাও সংজ্ঞায়িত নয় (আসল: `ensurePdfJs`) | PDF লিংক থাকলে পেজ রিড fail → URL বাদ |
| ৪ | `ensurePdfJs` **ঘোষণাটাই** ক্রলারের অনেক পরে (`~4492`) | ফাংশন হোস্টিং না থাকায় TDZ-তে ReferenceError-এর ঝুঁকি | একই ফল |
| ৫ | অটো-সার্চ গেট নতুন করে লেখার সময় "গ্লোব অফ ⇒ সার্চ নয়" গ্যারান্টি **দুর্বল হয়ে গিয়েছিল** | `r8SearchPolicy()` পড়ত `S.settings.searchPolicy` — এই সেটিং UI-তেই ছিল না, ফলে fallback `'auto'` | ইউজার গ্লোব বন্ধ করেও সার্চ API কল খরচ হতো |
| ৬ | একই প্রশ্ন ভিন্ন প্রোভাইডারে গেলে **ক্যাশ মিস** | পুরনো `srchCacheKey`-এ provider id ছিল | failover-এর পর প্রতিটি প্রশ্ন আবার নেটওয়ার্ক কলে |
| ৭ | "ক্রিকেট" ফলাফল রেপো রেট প্রশ্নে ৪ নম্বরে টিকে যেত | কোনো স্কোর-ফ্লোর ছিল না; ৪০ baseline + freshness-এ অপ্রাসঙ্গিক পেজ উঠে আসত | উত্তরে ভুল সোর্স, বিভ্রান্তিকর |
| ৮ | ইংরেজি non-BD সাইট বাংলা প্রশ্নে "off-topic" ধরার উপায় ছিল না | স্ক্রিপ্ট আলাদা হলে টোকেনওভারল্যাপ শূন্য → সবকিছুই off-topic মনে হতো | ভুলভাবে ভালো ইংরেজি সোর্স বাদ পড়ার ঝুঁকি |
| ৯ | বাংলা টোকেনাইজেশন `\p{L}` দিয়ে ভাঙছিল (`ব্যাংকের` → `ব`,`য`,`ক`…) | `r8QueryToks`-এ `\p{M}` বাদ | ম্যাচিং/ডিডুপ/অফ-টপিক সব দুর্বল |
| ১০ | একই রকম plan-কোয়েরি (`… repo rate` / `… repo rate 2026`) দুটোই সার্চে যেত | `dedupeQueries`-এ শুধু শব্দ-সেট Jaccard | বাজেট ও API খরচ নষ্ট |
| ১১ | `src/msaiEngine.js` কখনো eval-এ র‍্যাংকার হিসেবে লোড হতো না → **eval সবসময় fallback ranker মাপত** | `scripts/eval-search.mjs` `import()` করত, কিন্তু ফাইলে export নেই | "টেস্ট পাস" হলেও আসল কোড মাপা হতো না |

### ১৭.২ ফাইল ও ফাংশন — কী বদলাল

**`src/msaiEngine.js`** (সব কিছু `initMsAiApp()`-এর ভেতরে; কোনো টপ-লেভেল export নেই — বিল্ড ভাঙে)

| এলাকা | ফাংশন / নতুন প্রতীক | পরিবর্তন |
|---|---|---|
| ক্লাসিফিকেশন | `classify()`, `FRESH/HISTQ/CURQ/ENUM_RE` | অপরিবর্তিত API; `r8Budget` এখন ইনটেন্ট অনুযায়ী কোটো দেয় |
| অটো-সার্চ | `r8SearchPolicy`, `r8NeedSearch`, `needsSearch` | পলিসি `always/auto/off`; গ্লোব অফ ⇒ `off` (আগের আচরণ সংরক্ষিত), "Never" সব সময় জেতে |
| কোয়েরি | `dedupeQueries`, `r8QKey`, `R8_QVOL` | বছর/`today`/`latest`/`সর্বশেষ` নরমালাইজ করে ৭২% ওভারল্যাপ বা containment-এ ডিডুপ |
| বাংলা | `r8BnNorm`, `r8BnStem`, `R8_BN_SUF`, `toks`, `r8QueryToks` | ZWJ/ZWNJ/BOM সরানো, `ো→ো`, nukta বাদ, NFC, হালকা স্টেমিং; `\p{M}` যোগ |
| প্রোভাইডার | `searchOne` (Tavily `include_answer`, Serper `relatedSearches`/`peopleAlsoAsk`, Exa `highlights`) | ফ্রি সিগন্যাল ব্যবহার — বাড়তি কলে নয় |
| রাউটিং | `r5ArifOrder`, `r5FoLive/Note/Ok/Best` | অপরিবর্তিত; এখন ডেড-কি সেশনজুড়ে মনে রাখা হয় (`S.srchStats`) |
| ক্যাশ | `srchCacheKey`, `SRCH_CACHE`, `R8_L2`, `r8L2Load/Save` | key = প্রোভাইডারের **ক্যাপাবিলিটি** (id নয়); IndexedDB L2 (১৮০টি, ১.২ সে ডিবাউন্স), প্রাইভেট মোডে বন্ধ |
| ক্রল | `r8IsPdf`, `r8PdfSafe`, `r8PdfText`, `R8C`, `r8CrawlList`, `r8ReadAny`, `crawlTop` | PDF-safe, হোস্ট-ভিত্তিক ফেইলওভার, "N/M full pages" লগ |
| টেক্সট | `JUNK_G`, `cleanPageText` | `\p{L}` ভিত্তিক লাইন ফিল্টার; junk তখনই বাদ যখন লাইনের বড় অংশ জুড়ে |
| র‍্যাংকিং | `rankResults` (+`RRF`), `r8Select`, `r8OffTopic`, `r8ScoreFloor`, `r8DupOf`, `r8Confidence`, `voteBoost`+`r8VoteBoostCls` | ডোমেইন round-robin (২/৩ ক্যাপ), ≥৩ আলাদা রুট, snippet-only পেনাল্টি, ওয়্যার-কপি ডিটেকশন |
| গভীর রিসার্চ | `drPlan` (kind), `r8ResearchKind`, `r8KindQueries`, `r8KindStyle`, `r8ClaimExtract`, `r8SplitClaims`, `r8ClaimsMerge`, `r8VerifyClaims`, `r8VerifyPrompt`, `r8DimNeeds`, `r8FinalExtras`, `r8Independent` | ৬ ধাপ: প্ল্যান → মাল্টি-কোয়েরি → ক্রল → ক্লেইম লেজার → কনফ্লিক্ট/গ্যাপ → রিপোর্ট + কনফিডেন্স |
| প্রম্পট সেফটি | `r8Fence`, `R8_INJ`, `r8InjectScan` | স্নিপেট এখন untrusted ব্লকে; ইনজেকশন পেলে trust নামে |

**`tests/search/`** (নতুন)
`pipeline.test.mjs` (৫৩), `providers.test.mjs` (২০), `live-crawl.test.mjs` (১১), `engine-slice.mjs` (আসল ফাংশন লোডার), `harness.mjs`, `golden.jsonl`।

**`scripts/`** — `eval-search.mjs` এখন আসল র‍্যাংকার লোড করে (`ranker: src/msaiEngine.js (live)`), নতুন `record-search.mjs` (লাইভ key দিয়ে সত্যিকারের snapshot)।
**`.github/workflows/build-apk.yml`** — `npm run lint`-এর পরে `npm run test:search:unit` গেট।

### ১৭.৩ আর্কিটেকচার অক্ষত (আপনার শর্ত)

- UI/UX-এ কোনো পরিবর্তন নেই — একটিই নতুন কন্ট্রোল যোগ হয়েছে: **Settings → Search → AUTO-SEARCH WHEN** (Auto/Always/Never), কারণ কোডে এমন সেটিং দরকার ছিল যা UI-তে ছিল না; বাকি সব আগের স্ক্রিন।
- কোনো ফিচার বাদ যায়নি, নতুন external dependency নেই (pdfjs-dist আগেই ছিল), Firebase/analytics/tracking নেই, BYOK ও প্রাইভেট-মোড অপরিবর্তিত, Chat/Model Routing/Memory-র সিগনেচার বদলায়নি।

### ১৭.৪ কীভাবে ওয়ার্কফ্লো উন্নত হলো

```
প্রশ্ন → needsSearch/policy → classify → budget(queries, sources, crawl)
      → plan: subs + Bangla/English variants → dedupeQueries (নতুন)
      → searchFailover (capability-ordered, dead-key মেমোরি, L2 ক্যাশ)
      → r8FreeExpand (Tavily answer / Serper related — ফ্রি)
      → crawlTop (r8ReadAny: PDF-safe, host failover, ১ সোর্স = ১ রিড)
      → rankResults: RRF + trust + freshness + r8ScoreFloor + r8Select (ডোমেইন বৈচিত্র্য)
      → r8DupOf / syndication (একই ওয়্যার-কপি = এক সোর্স)
      → ডিপ হলে: claim ledger → verify → conflicts/gaps → রিপোর্ট + confidence
```
প্রতিটি ধাপে ব্যর্থতা কেবল সেই ধাপটাই degrade করে (আগের আচরণ), ফলাফল আংশিক হলেও উত্তর আসে।

### ১৭.৫ টেস্ট ও ফল (আসলেই চালানো)

| কমান্ড | ফল |
|---|---|
| `node --check src/msaiEngine.js` | ✓ (প্রতিটি ব্যাচের পর) |
| `npm run test:search:unit` → `pipeline.test.mjs` | **৫৩ passed, ০ failed** |
| `… providers.test.mjs` | **২০ passed, ০ failed** |
| `… live-crawl.test.mjs` | **১১ passed, ০ failed** (লাইভ পেজ fetch এই স্যান্ডবক্সে ব্লকড → সেটি স্কিপ, ফিক্সচার টেস্ট চলে) |
| `npm run eval:search` | **ranker: `src/msaiEngine.js (live)`**, `bn-fresh-01` ✓ recall 1.0 / MRR 1.0 / dup 0 |
| `npm run lint` (tsc) | ✓ |
| `npm run build` | ✓ `dist/{index.html,manifest.json,sw.js}` |
| `CAPACITOR_BUILD=true npm run build` | ✓ `www/index.html`, PWA leak নেই |
| `node scripts/record-search.mjs` | key ছাড়া থামে; ভুল key দিলে "no results — snapshot not written" (কিছু বানায় না) |

যে আচরণগুলো **প্রমাণিত** (অ্যাসার্শনসহ): বাংলা স্টেমিং (১২/১২), গ্লোব-অফ/Never/Always গেট, বাজেট (fact<compare<deep), ওয়্যার-কপি ডিটেকশন, ডোমেইন ডাইভার্সিটি ≥৩ রুট, অফিশিয়াল সোর্স শীর্ষে, `.xyz` spam বাদ, ক্রিকেট-জাতীয় অফ-টপিক বাদ, double-count না করা, 401 → fallback, dead key আর রিট্রাই হয় না, সব ডাউন → পরিষ্কার এরর, রিপিট প্রশ্নে ০ রিকোয়েস্ট, provider id বদলালেও ক্যাশ হিট, private mode-এ unapproved কল হয় না, বাংলা কোয়েরি অক্ষত যায়, ক্লেইম ভেরিফিকেশন ভুল সংখ্যা ধরে, DR রিপোর্ট extras।

### ১৭.৬ সীমাবদ্ধতা (সৎ তালিকা)

1. **লাইভ সার্চ API এই স্যান্ডবক্স থেকে কল করা যায়নি** (কোনো key নেই, নেটওয়ার্ক ব্লকড)। তাই ২০টি গোল্ডেন কেসের মধ্যে **১টি** (`bn-fresh-01`, হাতে লেখা ডেমো) snapshot আছে; বাকি ১৯টির জন্য আপনার key দিয়ে `npm run record:search` চালাতে হবে — কোড প্রস্তুত ও পরীক্ষিত।
2. লাইভ ক্রল (আসল পেজ থেকে টেক্সট) এখানে চালানো যায়নি; ক্রল-পরবর্তী সব লজিক ফিক্সচার দিয়ে যাচাই করা, কিন্তু আসল ওয়েবসাইটের HTML-এ `cleanPageText`-এর আচরণ আপনার ডিভাইসে একবার দেখে নেওয়া উচিত।
3. ডিপ রিসার্চের **পুরো ৬-ধাপ** মডেল কলসহ চালাতে মডেল key দরকার; প্রতিটি ধাপের প্রম্পট ও ক্লেইম-লজিক আলাদাভাবে টেস্ট করা, কিন্তু end-to-end আউটপুট গুণমান রিয়েল ব্যবহারে দেখতে হবে।
4. LLM-ভিত্তিক কোয়েরি প্ল্যানিং-এর গুণমান মডেলের উপর নির্ভরশীল (আগের মতোই)।
5. DOM-নির্ভর UI কোড এখনো unittest-এ ঢোকানো যায় না (একই ফাইলে); শুধু সার্চ-পাইপলাইনের বিশুদ্ধ অংশ টেস্ট করা।

### ১৭.৭ পরের ধাপ (সুপারিশ)

```bash
npm run test:search:unit        # যেকোনো পরিবর্তনের আগে/পরে
MSAI_SEARCH_KEY=... npm run record:search     # ১৯টি বাকি snapshot
npm run eval:search             # recall/MRR/dup মাপুন
```
এরপর GitHub-এ push করলে CI-তে lint + নতুন টেস্ট + PWA + APK সব একসাথে যাবে (v1.24)।
