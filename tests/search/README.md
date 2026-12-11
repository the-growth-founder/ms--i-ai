# Search pipeline — tests, evaluation and snapshots

এই ফোল্ডারে সার্চ-পাইপলাইনের তিন স্তরের যাচাই থাকে। সবগুলো **অ্যাপের আসল কোড** চালায়
(`src/msaiEngine.js`), কোনো কপি নয় — `engine-slice.mjs` ফাইলটি `initMsAiApp()` ক্লোজারের ভেতর থেকে
সার্চ-সেকশনগুলো কেটে Node-এর `vm`-এ লোড করে।

## ফাইল

| ফাইল | কাজ | কমান্ড |
|---|---|---|
| `pipeline.test.mjs` | ৫৩টি অ্যাসার্শন: বাংলা স্টেমিং, অটো-সার্চ গেট, বাজেট, ডিডুপ, RRF/ডোমেইন ডাইভার্সিটি, ক্লেইম ভেরিফিকেশন | `npm run test:search:unit` |
| `providers.test.mjs` | ২০টি অ্যাসার্শন: প্রোভাইডার failover, dead-key, সব-ডাউন এরর, L2 ক্যাশ, private mode, spam/off-topic বাদ | `npm run test:search:unit` |
| `source.test.mjs` | ১৩৬টি অ্যাসার্শন: প্রশ্ন-ধরন সোর্স প্ল্যান, ১১-শ্রেণি ক্লাসিফিকেশন, আর্টিকেল-স্তরের নির্ভরযোগ্যতা, স্বাধীনতা (কপি ≠ নিশ্চিতকরণ), প্রমাণ-স্প্যান, ৫-স্তরের ক্লেইম স্টেটাস, বিরোধ, citation precision, কভারেজ গেট | `npm run test:search:unit` |
| `live-crawl.test.mjs` | `cleanPageText`/`r8IsPdf` ফিক্সচার + (নেট থাকলে) আসল পেজ fetch | `npm run test:search:live` |
| `engine-slice.mjs` | আসল ফাংশন লোডার (`searchFailover`, `searchOne`, `crawlTop`, `rankResults`, `classify`) | — |
| `harness.mjs` | বিশুদ্ধ ফাংশন লোডার (স্টেট/নেটওয়ার্ক ছাড়া) | — |
| `golden.jsonl` | এক লাইনে একটি কেস: `q`, `must_include_domains`, `must_match`, `no_match`, `min_distinct_roots` | — |
| `snapshots/<id>.json` | ওই কেসের আসল সার্চ ফলাফল (`all`) + র‍্যাংক করা তালিকা (`out`) | `npm run record:search` |

## কীভাবে চালাবেন

```bash
npm run test:search:unit        # নেটওয়ার্ক ছাড়া — CI-তেও চলে
npm run test:search:live        # ক্রলিং ফিক্সচার + লাইভ (নেট থাকলে)
npm run eval:search             # snapshot-গুলোর ওপর আসল র‍্যাংকার চালিয়ে মেট্রিক্স
```

`eval-search.mjs` এখন `tests/search/harness.mjs` দিয়ে **আসল `rankResults`/`classify`** লোড করে,
তাই রিপোর্টের প্রথম লাইনে `ranker: src/msaiEngine.js (live)` দেখবেন।

## snapshot রেকর্ড করা (আপনার নিজের key দিয়ে)

```bash
MSAI_SEARCH_KEY=... npm run record:search                    # যেগুলোর snapshot নেই
MSAI_SEARCH_KEY=... npm run record:search -- --id bn-fresh-01 --force
MSAI_SEARCH_KEY=... MSAI_SEARCH_PROVIDER=tavily MSAI_CRAWL=0 npm run record:search
```

- `searchFailover` → `crawlTop` → `rankResults` — ঠিক অ্যাপের ক্রমে চলে।
- ফলাফল না এলে snapshot **লেখা হয় না** (কিছু বানানো হয় না)।
- key শুধু মেমরিতে ব্যবহৃত হয়, ফাইলে বা snapshot-এ কখনো লেখা হয় না (`snapshot`-এ শুধু title/url/text/date)।
- `fullPages` ফিল্ড বলে কতগুলো পেজ আসলে পুরো পড়া গেছে।

## নতুন কেস যোগ করা

`golden.jsonl`-এ এক লাইন যোগ করুন:

```json
{"id":"bn-news-02","q":"রাজশাহীতে নতুন বিশ্ববিদ্যালয়ের সর্বশেষ খবর","lang":"bn","type":"news","must_include_domains":["prothomalo.com","thedailystar.net"],"must_match":["বিশ্ববিদ্যালয়"],"min_distinct_roots":3,"max":6}
```

তারপর `npm run record:search -- --id bn-news-02` → `npm run eval:search`।

## কেন `export` দিয়ে সমাধান করা হয়নি

`initMsAiApp()`-এর বাইরে কিছু export করলে Vite বিল্ড `PARSE_ERROR` দেয় (এই রেপোতে পরীক্ষিত)।
তাই ভারী রিফ্যাক্টর না করে Node-এর `vm` দিয়ে কোড স্লাইস করা হয়েছে — অ্যাপ বান্ডলে কিছুই যোগ হয় না।
ভবিষ্যতে যদি `src/search/rank.js` মডিউল আলাদা হয়, `eval-search.mjs` নিজেই সেটা আগে খুঁজে নেবে।
