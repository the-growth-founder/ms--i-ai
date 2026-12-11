# MS-@i — Advanced Source Intelligence: বাস্তবায়ন রিপোর্ট (বাংলা)

> তারিখ: ১১ ডিসেম্বর ২০২৬ · ফাইল: `src/msaiEngine.js` · টেস্ট: `tests/search/source.test.mjs`
>
> শ্রেণি-বিভাজন: **[ডকুমেন্টেড]** = প্রতিযোগীর অফিসিয়াল ডক/হেল্প সেন্টারে লেখা · **[পর্যবেক্ষণ]** = কোড বা API রেসপন্স দেখে পাওয়া · **[সুপারিশ]** = আমার নিজের ইঞ্জিনিয়ারিং সিদ্ধান্ত (কোনো কোম্পানির অপ্রকাশিত অ্যালগরিদম নকল করা হয়নি)।

---

## ১. প্রথমে বাস্তব প্রোডাক্টে কী আছে (গবেষণার সারাংশ)

- **[ডকুমেন্টেড]** OpenAI Responses API-তে **`sources`** (মডেল যত পেজ দেখেছে) আর **`url_citation` annotation** (যেগুলোকে সত্যিই সাইট করেছে) আলাদা; citation-এ `start_index`/`end_index` থাকে, অর্থাৎ citation উত্তরের নির্দিষ্ট অংশে বাঁধা। সার্চের ভিতরে `search` / `open_page` / `find_in_page` আলাদা ধাপ।
- **[ডকুমেন্টেড]** Anthropic-এর `web_search` টুলে `max_uses` দিয়ে সার্চ বাজেট, `allowed_domains`/`blocked_domains`, এবং প্রতিটি citation-এ **`cited_text`** (≤১৫০ অক্ষরের উদ্ধৃতি)। ডকে লেখা: এক-তথ্যের প্রশ্নে ১–৩ সার্চ, তুলনামূলক গবেষণায় ১০+।
- **[ডকুমেন্টেড]** Gemini-র `groundingMetadata`-তে `groundingChunks` (সোর্স) + `groundingSupports` (উত্তরের `segment{startIndex,endIndex}` ↔ একাধিক চাঙ্ক) — অর্থাৎ **এক দাবি, একাধিক সোর্স**।
- **[ডকুমেন্টেড]** Perplexity-তে সোর্স আসে `search_results` আইটেমে (`id,url,title,snippet,date`), উত্তরে মার্কার `[1]`/`[web:1]`; multi-step-এ **সব ব্যাচ** জমা করতে হয়; ডক স্পষ্টভাবে নিষেধ করে — "never ask the model to generate source URLs"।
- **[ডকুমেন্টেড]** Microsoft-এর Grounding with Bing Search-এ ডেভেলপার **raw কনটেন্ট পান না** — শুধু মডেলের উত্তর + citation + Bing query লিংক; রেফারেন্স Microsoft যেভাবে দিয়েছে সেভাবেই দেখাতে হয়।

**পাঁচটির সাধারণ শিক্ষা (আমার বিশ্লেষণ):** (১) retrieval আর attribution আলাদা রাখা, (২) citation-কে টেক্সট-স্প্যানে বাঁধা, (৩) সার্চ বাজেট প্রশ্ন-ভিত্তিক, (৪) কল করা ফলাফল ≠ প্রমাণ, (৫) সোর্স দেখানো বাধ্যতামূলক।

## ২. রেপোর ফরেনসিক ফল (অস্তিত্ব-যাচাই)

`rankResults` (~১১৩০), `crawlTop`, `research()`, `searchFailover`, `r5FarhanTrust`, `r5NusratGroups`, `r5RashedCites`, `verifyCites`, `r8ClaimExtract`, `r8VerifyClaims`, `drPlan`/`drDim`/`drRun` — সবই বাস্তবে আছে এবং কাজ করে (৫৩ + ২০ টেস্ট আগে থেকেই পাস)।

**যা সত্যিই অনুপস্থিত ছিল** (বানানো সমস্যা নয়, কোডে যাচাই করা):
1. প্রশ্নের ধরন অনুযায়ী **সোর্স প্ল্যান** — সব প্রশ্নে একই ওয়েট।
2. **সোর্স ক্লাস** (primary/secondary/opinion/press-release/forum/aggregator) — `kind` ও `trust` ছিল, শ্রেণি ছিল না।
3. **প্রতি-আর্টিকেল নির্ভরযোগ্যতা** — ডোমেইন প্রায়োরই প্রধান ছিল।
4. **স্বাধীন উৎস গণনা** — শুধু "also carried by N" ব্যাজ।
5. **দাবি-স্তরের যাচাইয়ের ৫ স্তর** — শুধু সংখ্যা-মিল হ্যাঁ/না।
6. **citation ↔ পেজ-টেক্সট যাচাই** — URL বৈধ হলেই citation টিকে যাচ্ছিল।
7. **বিরোধ সনাক্তকরণ** ও **প্রশ্ন-স্তরের কভারেজ গেট**।

## ৩. যা বানানো হলো — ফাংশন ধরে ধরে

| ফাংশন | কাজ | কোথায় যুক্ত |
|---|---|---|
| `R9_KINDS`, `r9KindOf`, `r9Plan` | ৮টি গবেষণা-ধরন (political/scientific/technical/current/historical/comparative/statistical/product); প্রতিটির `need`, `weight`, `prefer`, `plan` | `rankResults` + উত্তর পাথ + `drPlan` |
| `R9_PUBLISH`, `R9_BD_ORG`, `R9_DOCS`, `R9_BLOG`, `r9Classify` | ১১-শ্রেণির মাল্টি-লেবেল শ্রেণিবিন্যাস; publisher identity আলাদা, article role (opinion/docs) আলাদা; প্রতিটি লেবেলের কারণ `why[]` | `rankResults`, `drDim`, `r9FinalExtras` |
| `r9Reliability` | প্রশ্ন-ভিত্তিক ওয়েট ভেক্টর × প্রমাণ-সংকেত (author/date/sections/আকার/জাঙ্ক) → ০–১০০ স্কোর + `why[]` + `meets[]` | `rankResults`-এ ±০.১০ যোগ, trust রিমিক্স |
| `r9Root`, `r9Independence` | `bb.org.bd`-এর মতো মাল্টি-লেবেল রুট সংরক্ষণ; syndication ক্লাস্টার ও primary গণনা → `{origins, sites, primary, syndicated}` | `r8Select`, `drDim`, `r9FinalExtras` |
| `r9Sentences`, `r9Nums`, `r9Evidence` | উপ-বাক্য প্রমাণ-স্প্যান; সংখ্যা-মিল না হলে `number-mismatch`; স্নিপেট-only আলাদা | `r9Verify`, `r9CiteMap` |
| `r9Verify` | ৫ স্তর: `verified` / `strongly supported` / `partially supported` / `conflicting` / `unverified` — প্রতিটির কারণ | `drDim`-এ claim ledger |
| `r9Conflicts` | একই ডাইমেনশনে ভিন্ন সংখ্যা/বছর; শব্দ-মিল + সাধারণ শব্দের শর্ত | `r9FinalExtras` |
| `r9CiteMap`, `r9Audit` | উত্তরের প্রতিটি `[n]` আসল পেজের বাক্যে যাচাই; অসমর্থিত/সীমার বাইরের citation বাদ; precision মেট্রিক | `send()`-এর উত্তর-পরবর্তী ধাপ, `drRun` |
| `r9Coverage`, `r9SourceGap` | প্রশ্নের কোন অংশ কোনো সোর্সেই নেই (উত্তর দেওয়ার আগেই), এবং উত্তরে কী বাদ পড়ল | উত্তর পাথ (`r9rules`) |
| `r9Brief`, `r9Prompt` | মডেলকে দেওয়া নিয়ম: কোন সোর্স আগে, কতগুলো স্বাধীন origin, কোন অংশ অজানা, কোথায় বিরোধ | সিস্টেম প্রম্পট |
| `r9FinalExtras` | DR রিপোর্টে "কতগুলো স্বাধীন origin, কোন দাবি এক-সোর্স, কোথায় বিরোধ, কোন ডাইমেনশন পাতলা" | `drRun` final |

## ৪. লুপের ক্রম ও বাজেট (Phase 5)

`r9Plan` → `searchFailover` → `crawlTop` → `rankResults` (r9 reliability সহ) → `r8Select` → `r9NeedPick` (প্রয়োজনীয় primary/official/academic সোর্স বাদ না পড়া) → `r9Classify`/`r9Independence`/`r9SourceGap` → `r9Prompt` → উত্তর → `r9Audit`।

**বাজেট অপরিবর্তিত** (`r8Budget`, `r5TaslimBudget`, `r5RumanaApply`) — কোনো নতুন রিকোয়েস্ট যোগ হয়নি। простые প্রশ্নে deep research ট্রিগার হয় না, কারণ `r9Plan` শুধু লেবেল ঠিক করে, সার্চ-সংখ্যা বাড়ায় না (এবং `r9SourceGap` সম্পূর্ণ মডেল-ফ্রি)।

## ৫. টেস্ট (Phase 8) — মিথ্যা স্ন্যাপশট নয়, হাতে-লেবেল করা গ্রাউন্ড ট্রুথ

`tests/search/source.test.mjs` → **১৩৬টি অ্যাসারশন**, সবই আসল ফাংশন (`engine-slice.mjs` দিয়ে `src/msaiEngine.js` থেকে লোড):

| ক্ষেত্র | কী যাচাই হয় |
|---|---|
| পরিকল্পনা | ৮ ধরনের প্রশ্ন → সঠিক ধরন, ওয়েটের যোগফল ১, statistical-এ primary ≥ authority |
| শ্রেণিবিন্যাস | ১৬টি বাস্তব URL → লেবেল + publisher + কারণ; opinion-এ publisher টেকে, role বদলায় |
| নির্ভরযোগ্যতা | official > news > blog; প্রশ্ন বদলালে স্কোর বদলায়; undated কম পায় |
| স্বাধীনতা | ৪ পেজ = ৪ সাইট কিন্তু ২ origin; রিপ্রিন্ট গণনায় আসে |
| প্রমাণ | সঠিক বাক্য = supporting; ভুল সংখ্যা = mismatch; স্নিপেট-only আলাদা |
| দাবি | verified / strong / partial / conflicting / unverified — পাঁচটিই |
| বিরোধ | একই ডাইমেনশনে ৯.৫০ vs ১০.০০ ধরা পড়ে, অসম্পর্কিত দাবি জোড়া লাগে না |
| citation | precision ০–১, সীমার বাইরের id বাদ, support ছাড়া citation drop/flag |
| কভারেজ | অপ্রশ্নোত্তর অংশ ও thin ফ্ল্যাগ |
| রিগ্রেশন | আগের ৫৩ + ২০ + ১১ (live) সব পাস |

**বিল্ড যাচাই:** আলাদা কপিতে `tsc --noEmit` ✓, `vite build` ✓, `CAPACITOR_BUILD=true vite build` ✓, `test:search:unit` ✓ (মোট ২০৯টি অ্যাসারশন)।

## ৬. দক্ষতা ও ক্যাশ (Phase 7)

- নতুন কোনো নেটওয়ার্ক কল, ডিপেন্ডেন্সি বা ক্রল যোগ হয়নি। r9-এর সব ধাপ লোকাল ও মডেল-ফ্রি।
- `SRCH_TTL` ক্যাশ, `R8_L2` এভিডেন্স-রিইউজ, `r8ReadAny` পেজ-রিইউজ আগের মতোই।
- UGC/সোশ্যাল সোর্সে কম ওয়েট, তাই কম দামি কনটেন্টে কম কনটেক্সট খরচ হয়।
- কোনো Firebase/analytics/ট্র্যাকিং নেই; `S` (localStorage) ছাড়া কোথাও নতুন কিছু সংরক্ষিত হয় না — শুধু `am.sources`, `am.evidence`, `am.citeMap`, `m.job.r9` ফিল্ড।

## ৭. নিয়ম ১–১১ (Phase 9) — মানা হয়েছে কি না

1. **আর্কিটেকচার অপরিবর্তিত** — হ্যাঁ, পুরোনো ফাংশন মুছে ফেলা হয়নি, শুধু যোগ।
2. **UI-তে হাত দেওয়া হয়নি** — হ্যাঁ, কোনো JSX/CSS পরিবর্তন নেই; নতুন ডেটা অভ্যন্তরীণ।
3. **প্রোভাইডার/সার্চ ইন্টিগ্রেশন অক্ষত** — হ্যাঁ।
4. **কোনো নতুন ডিপেন্ডেন্সি নেই** — হ্যাঁ, `package.json`-এ শুধু নতুন টেস্ট স্ক্রিপ্ট।
5. **local-first + BYOK** — হ্যাঁ, কোনো কিই কোডে লেখা হয়নি, লগে ছাপা হয়নি।
6. **রিগ্রেশন নেই** — হ্যাঁ, ২০৯টি অ্যাসারশন পাস, বিল্ড পাস।
7. **মিথ্যা সম্পূর্ণতার দাবি নেই** — হ্যাঁ, নিচের সীমাবদ্ধতা পড়ুন।
8. **অপ্রকাশিত অ্যালগরিদম নকল নয়** — হ্যাঁ, সব ওয়েট আমার নিজের সিদ্ধান্ত।
9. **বাংলায় রিপোর্ট, ফাইল+ফাংশন নামসহ** — এই ডকুমেন্ট।
10. **একাধিক মডেল-কল ছাড়াই উন্নতি** — হ্যাঁ, প্রতি-উত্তরে ০ অতিরিক্ত কল।
11. **অপ্রয়োজনীয় ক্যাশ/ক্রল বন্ধ** — হ্যাঁ, বরং `r9SourceGap` আগেই থামিয়ে দেয়।

## ৮. সৎ সীমাবদ্ধতা

- **লাইভ যাচাই হয়নি:** এখানে নেটওয়ার্ক ইগ্রেস বা সার্চ API কী নেই। তাই "মডেল + আসল সার্চে গুণমান কতটা বাড়ল" তা এই পরিবেশে মাপা সম্ভব নয় — শুধু ডিটারমিনিস্টিক অংশ (শ্রেণি, নির্ভরযোগ্যতা, independence, citation যাচাই, বিরোধ, কভারেজ) মাপা হয়েছে।
- **কভারেজ গেট শব্দ-ভিত্তিক** (`r8DocToks`): সমার্থবাচক শব্দ ("রেপো রেট" vs "policy rate") মিস হতে পারে।
- **`r9Verify` `verified`** মানে "দুই স্বাধীন পেজে ওই বাক্য/সংখ্যা পাওয়া গেছে", বৈজ্ঞানিক সত্য নয়।
- **ফেডারেল ট্রাস্ট লিস্ট** (`R9_TRUST_DOMAINS`, `R9_BD_ORG`) হাতে লেখা — নতুন প্রতিষ্ঠান যোগ করলে মিস হতে পারে; `r9Classify` তখন `Independent` বলবে, ভুল তথ্য দেবে না।
- **PDF/স্ক্রিনশট-ভিত্তিক পেজ**-এ টেক্সট এক্সট্রাকশন দুর্বল হলে evidence check `not-found` বলতে পারে (নিরাপদ দিকেই ব্যর্থ হয় — citation বাদ যায়, ভুল প্রমাণ দেখায় না)।

## ৯. পরবর্তী ধাপ (প্রস্তাব)

1. আপনার API কী দিয়ে `npm run record:search` চালিয়ে আসল ২০টি গোল্ডেন কেসে r9-এর প্রভাব রেকর্ড করা।
2. `R9_BD_ORG` তালিকাটি `S.settings` থেকে সম্পাদনযোগ্য করা (ব্যবহারকারীর নিজের ডোমেইন বাড়াতে পারবেন) — UI না বদলে।
3. `r9SourceGap`-এর জন্য বাংলা সমার্থ-শব্দ অভিধান।

## ১০. ফাইল তালিকা

- `src/msaiEngine.js` — r9 লেয়ার (নতুন ~৭০০ লাইন) + `rankResults`, `r8Select`, `send()`, `drPlan`, `drDim`, `drRun`-এ ওয়্যারিং
- `tests/search/source.test.mjs` — নতুন, ১৩৬ অ্যাসারশন
- `tests/search/engine-slice.mjs` — r9 ব্লক ও এক্সপোর্ট যোগ
- `package.json` — `test:search:unit`-এ নতুন টেস্ট
- `docs/source-intelligence-research-bn.md` — গবেষণা (ডকুমেন্টেড/পর্যবেক্ষণ/সুপারিশ আলাদা)
- `docs/source-intelligence-implementation-bn.md` — এই রিপোর্ট

---
*কোনো ফিচার "সম্পূর্ণ" ঘোষণা করা হয়নি; উপরের সীমাবদ্ধতাগুলো এখনও সত্য।*
