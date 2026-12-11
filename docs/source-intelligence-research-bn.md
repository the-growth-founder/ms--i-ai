# MS-@i — Source Intelligence: প্রোডাক্ট রিসার্চ, গ্যাপ অ্যানালাইসিস ও আর্কিটেকচার সিদ্ধান্ত

> তারিখ: ১১ ডিসেম্বর ২০২৬ · ভিত্তি: পাবলিক অফিসিয়াল ডকুমেন্টেশন (নিচে লিংক) + রেপো কোড (`src/msaiEngine.js`)
>
> **গুরুত্বপূর্ণ নিয়ম:** কোনো কোম্পানির **অপ্রকাশিত ইন্টারনাল অ্যালগরিদম** এখানে তথ্য হিসেবে লেখা হয়নি।
> প্রতিটি দাবিকে তিন শ্রেণিতে ভাগ করা হয়েছে — `[ডকুমেন্টেড]` (অফিসিয়াল ডক/হেল্প সেন্টার),
> `[পর্যবেক্ষণ]` (API রেসপন্সের গঠন থেকে বোঝা যায়), `[আমার সুপারিশ]` (MS-@i-এর জন্য আমার ডিজাইন সিদ্ধান্ত)।

---

## ১. পাঁচটি রেফারেন্স অ্যাপ্লিকেশনে যা সত্যিই প্রকাশ্য

### ১.১ OpenAI (ChatGPT Search / Responses API)

| বিষয় | প্রকাশিত তথ্য | শ্রেণি |
|---|---|---|
| সার্চ টুল | Responses API-তে `tools:[{type:'web_search'}]`; মডেল নিজেই ঠিক করে সার্চ করবে কি না | ডকুমেন্টেড |
| Action টাইপ | `web_search_call.action` = `search` / `open_page` / `find_in_page` — অর্থাৎ মডেল **পেজ খোলা** ও **পেজের ভিতরে খোঁজা** আলাদা ধাপ হিসেবে করে | ডকুমেন্টেড |
| Cited vs Consulted | `sources` = মডেল **যত URL দেখেছে**; `url_citation` annotation = যে ক'টাকে **সত্যিই সাইট করেছে**। ডকে স্পষ্ট: "the number of sources is often greater than the number of citations" | ডকুমেন্টেড |
| Citation-এর গঠন | `url`, `title`, `start_index`, `end_index` — উত্তরের **কোন অক্ষর থেকে কোন অক্ষর** পর্যন্ত ওই সোর্স প্রযোজ্য | ডকুমেন্টেড |
| Query rewriting | হেল্প সেন্টার: "typically rewrites your query into one or more targeted queries", পরে আরও নির্দিষ্ট কোয়েরি পাঠাতে পারে | ডকুমেন্টেড |
| Ranking | "ranks results using multiple factors… Placement is not guaranteed" — কোনো ফ্যাক্টর তালিকা প্রকাশিত **নয়** | ডকুমেন্টেড |
| `search_context_size` | low/medium/high — কতটা কনটেক্সট দেওয়া হবে; কিন্তু সংখ্যা বা সোর্স-সংখ্যার গ্যারান্টি নেই | ডকুমেন্টেড |

**MS-@i-এর জন্য প্রাসঙ্গিক প্যাটার্ন:** *searched ≠ cited* আলাদা রাখা, এবং citation-কে উত্তরের নির্দিষ্ট অংশের সাথে বাঁধা।

### ১.২ Anthropic (Claude web search tool)

| বিষয় | প্রকাশিত তথ্য | শ্রেণি |
|---|---|---|
| টুল | `web_search_20250305`; নতুন ভার্সনে `web_search_20260209` (dynamic filtering), `web_search_20260318` (response inclusion) | ডকুমেন্টেড |
| বাজেট | `max_uses` — এক টার্নে সর্বোচ্চ সার্চ। ডক: "Single-fact queries typically use 1–3 searches; comparative or multientity research can use 10 or more" **এবং failed search-ও লিমিটে গোনা হয়** | ডকুমেন্টেড |
| ডোমেইন কন্ট্রোল | `allowed_domains` / `blocked_domains` (একসাথে দুটো নয়), `user_location` | ডকুমেন্টেড |
| Citation বাধ্যতামূলক | "Citations are always enabled for web search"; প্রতিটি `web_search_result_location`-এ `url`, `title`, `cited_text` (≤১৫০ অক্ষর) | ডকুমেন্টেড |
| এরর আচরণ | সার্চ ব্যর্থ হলেও API **200** ফেরে, ভিতরে `web_search_tool_result_error` + `error_code` (`too_many_requests`, `max_uses_exceeded`, `unavailable` …) | ডকুমেন্টেড |
| খরচ | $১০ / ১,০০০ সার্চ; citation ফিল্ড টোকেন হিসেবে গোনা হয় না | ডকুমেন্টেড |

**প্যাটার্ন:** citation-এর সাথে **উদ্ধৃত অংশের টেক্সট** (`cited_text`) রাখা — এটাই "এই দাবির প্রমাণ এই পেজের এই বাক্য" বানায়। আর সার্চ বাজেটকে প্রশ্নের ধরনের সাথে বাঁধা।

### ১.৩ Google (Gemini — Grounding with Google Search)

| বিষয় | প্রকাশিত তথ্য | শ্রেণি |
|---|---|---|
| কাঠামো | `groundingMetadata` → `groundingChunks` (সোর্স) + `groundingSupports` (উত্তরের অংশ ↔ চাঙ্ক इंडेक्स) + `webSearchQueries` | ডকুমেন্টেড |
| Support-এর গঠন | `segment{startIndex,endIndex,text}` + `groundingChunkIndices[]` — এক বাক্য একাধিক সোর্সকে সমর্থন করতে পারে | ডকুমেন্টেড |
| Redirect URI | `groundingChunks[].web.uri` আসলে Google-এর redirect; canonical URL নয় | ডকুমেন্টেড/পর্যবেক্ষণ |
| চাঙ্ক ডুপ্লিকেট | একই URL একাধিকবার চাঙ্কে আসতে পারে; URL দিয়ে ডিডুপ করা দরকার | পর্যবেক্ষণ (ডকের সতর্কতা) |

**প্যাটার্ন:** **claim → multiple sources** ম্যাপিং (এক দাবি, একাধিক সোর্স), এবং URL-normalisation।

### ১.৪ Perplexity (Agent/Search API)

| বিষয় | প্রকাশিত তথ্য | শ্রেণি |
|---|---|---|
| ফলাফল আলাদা | `search_results` আইটেমে প্রতিটি সোর্সের `id`, `url`, `title`, `snippet`, `date`; উত্তরে `[1]` / `[web:1]` মার্কার সেই id-তে যায় | ডকুমেন্টেড |
| একাধিক ব্যাচ | multi-step (deep research) একাধিক `search_results` ইভেন্ট দেয়, **সব ব্যাচ জমা করতে হয়**, নাহলে মার্কার রিজলভ হয় না | ডকুমেন্টেড |
| URL নিয়ে সতর্কতা | "**Never ask the model to generate source URLs**… Model-generated URLs can be hallucinated" | ডকুমেন্টেড |
| cited vs searched | "A source can appear in search_results without being cited" | ডকুমেন্টেড |
| effort | fast / low / medium / high — বাজেট ও গভীরতার স্তর | ডকুমেন্টেড |

**প্যাটার্ন:** সোর্স তালিকা **সার্চ API থেকে** নেওয়া, মডেল থেকে নয়; প্রতিটি মার্কার একটি **বাস্তব id**-তে যাচাই করা।

### ১.৫ Microsoft (Copilot / Grounding with Bing Search)

| বিষয় | প্রকাশিত তথ্য | শ্রেণি |
|---|---|---|
| কী ফেরে | মডেলের উত্তর **+ cited URL + Bing query লিংক**; raw ফলাফল ডেভেলপারের হাতে আসে না | ডকুমেন্টেড |
| Query গঠন | Copilot Studio: ব্যবহারকারীর প্রশ্ন থেকে "brief, focused keyword query" তৈরি করে Bing-এ পাঠায় | ডকুমেন্টেড |
| শর্ত | দুটো রেফারেন্স **Microsoft যেভাবে দিয়েছে সেভাবেই** দেখাতে হবে | ডকুমেন্টেড |
| পুরোনো Bing Search API | ১১ আগস্ট ২০২৫-এ retire — এখন Grounding Bing | ডকুমেন্টেড |

**প্যাটার্ন:** সোর্স দেখানো ব্যবহারকারীর জন্য **বাধ্যতামূলক**, শুধু সাজসজ্জা নয়।

---

## ২. পাঁচটির সাধারণ (ও প্রমাণযোগ্য) ডিজাইন নীতি

1. **Retrieval আর attribution আলাদা।** যত পেজ পড়া হয়েছে আর যত পেজ সাইট করা হয়েছে — দুটো আলাদা জিনিস (OpenAI `sources` vs annotations; Perplexity `search_results` vs `[n]`)।
2. **প্রতিটি citation একটি নির্দিষ্ট টেক্সট-স্প্যানে বাঁধা** (OpenAI `start_index/end_index`, Gemini `groundingSupports.segment`, Anthropic `cited_text`)। শুধু "সোর্স লিস্ট" যথেষ্ট নয়।
3. **সার্চ বাজেট প্রশ্নের ধরন অনুযায়ী** (Anthropic `max_uses` ১–৩ vs ১০+, Perplexity effort levels)।
4. **সোর্স ফিল্টার/নিয়ন্ত্রণ** (Anthropic allowed/blocked domains, `user_location`)।
5. **সার্চ ব্যর্থতা পুরো উত্তর ভাঙে না** — Partial result + স্পষ্ট এরর কোড।
6. **URL নরমালাইজেশন** (Gemini redirect URI, OpenAI `utm_source` গুজ) — একই পেজ যেন দুটো সোর্স না হয়।

**যা প্রকাশে নেই (তাই আমি অনুমান করিনি):** প্রতিটি ভেন্ডরের র‍্যাংকিং ফর্মুলা, সোর্স-অথরিটি স্কোর, ডুপ্লিকেট-ডিটেকশনের অ্যালগরিদম, contradiction-resolution লজিক। এগুলো `[আমার সুপারিশ]` হিসেবে ডিজাইন করা হয়েছে।

---

## ৩. MS-@i-তে আগে কী ছিল, কী নেই (ফরেনসিক)

| ক্ষমতা | আগের অবস্থা | প্রমাণ (ফাংশন) | সিদ্ধান্ত |
|---|---|---|---|
| প্রোভাইডার ফেইলওভার/হেলথ | ✅ শক্তিশালী | `searchFailover`, `r5FoNote`, `r5SumaiyaHedge` | রাখা |
| RRF + trust + freshness র‍্যাংকিং | ✅ আছে | `rankResults` | রাখা, উপরে r9 যোগ |
| কোয়েরি প্ল্যানিং | ✅ LLM + fallback | `planQueries`, `r6ShabnamPlan` | রাখা |
| ক্রলিং | ✅ আছে (PDF-সহ) | `crawlTop`, `r8ReadAny` | রাখা |
| ডুপ্লিকেট ক্লাস্টার | ✅ আছে | `r5NusratGroups` | রাখা, #origin হিসেবে ব্যবহার |
| Question-type অনুযায়ী **সোর্স প্ল্যান** | ❌ ছিল না (সব প্রশ্নে একই ওয়েট) | — | **নতুন `r9Plan` / `R9_KINDS`** |
| Source **class** (primary/secondary/opinion/aggregator/press-release/forum) | ❌ শুধু trust + kind | `trustOf`, `r5FarhanTrust` | **নতুন `r9Classify`** |
| Article-level reliability (publisher ≠ article) | ⚠️ আংশিক (ডোমেইন-ভিত্তিক) | `r5FarhanTrust` | **নতুন `r9Reliability`** (ফ্যাক্টর + ব্যাখ্যা) |
| স্বাধীন উৎস গণনা | ⚠️ শুধু ব্যাজ ("also carried by N") | `r8DupOf`, `alsoCited` | **নতুন `r9Independence`** (origin/sites/primary) |
| Claim-level status | ⚠️ শুধু সংখ্যা-মিল | `r8VerifyClaims` | **নতুন `r9Verify`** (৫ স্তর) |
| Citation ↔ সোর্স টেক্সট যাচাই | ❌ ছিল না (শুধু কার্যসম্মত URL যাচাই) | `r5RashedCites`, `verifyCites` | **নতুন `r9Evidence`, `r9CiteMap`, `r9Audit`** |
| Contradiction detection | ⚠️ শুধু একই ডাইমেনশনে সংখ্যা-পার্থক্য | `r6AnwarFlag` | **নতুন `r9Conflicts`** |
| Coverage gap | ⚠️ শুধু DR ডাইমেনশনে | `drCoverage`, `r5SohelCover` | **নতুন `r9Coverage`** (প্রশ্ন-স্তরে) |
| সার্চ বাজেট | ✅ আছে | `r8Budget`, `r5TaslimBudget` | রাখা |
| L2 ক্যাশ | ✅ আছে | `R8_L2`, `srchCacheKey` | রাখা |

---

## ৪. বাস্তবায়িত আর্কিটেকচার (r9 Source Intelligence)

```
প্রশ্ন
 → r9Plan(q,c)                 → ধরন (political/scientific/technical/current/historical/comparative/statistical/product)
                                  + কোন কোন ধরনের সোর্স দরকার + ওয়েট + কোয়েরি টেমপ্লেট
 → search/crawl (আগের মতোই)    → राন্কিংয়ে r9Reliability (প্রশ্ন-ভিত্তিক ওয়েট)
 → r9NeedPick                  → অফিশিয়াল/একাডেমিক ডক ছাড়া উত্তর আটকাবে না
 → r9Classify / r9Reliability  → প্রতি সোর্সের শ্রেণি + স্কোর + কারণ
 → r9Independence              → কতগুলো স্বাধীন origin (কপি = একই origin)
 → r9Evidence / r9Verify       → প্রতি দাবি: verified | strongly supported | partially | conflicting | unverified
 → r9Conflicts                 → একই দাবিতে ভিন্ন সংখ্যা/বছর
 → r9Coverage                  → প্রশ্নের কোন অংশ ঢাকা পড়েনি
 → r9Prompt                    → মডেলকে এই নিয়মগুলোই দেওয়া হয়
 → r9Audit / r9CiteMap         → উত্তরের প্রতিটি [n] আসল পেজের টেক্সটে যাচাই; না মিললে citation বাদ
```

**Deep Research-এ যোগ:** `drPlan`-এ প্রতি ডাইমেনশনের `srcNeed` + ধরন-ভিত্তিক কোয়েরি (site:gov.bd / doi / docs),
`drDim`-এ প্রতি ব্যাচের independence + missing source type, `r9Verify` দিয়ে claim ledger, `r9FinalExtras` দিয়ে
চূড়ান্ত রিপোর্টে "কতগুলো স্বাধীন origin, কোন দাবি এক-সোর্স, কোথায় বিরোধ"।

---

## ৫. পরিমাপ ও যাচাই

| মেট্রিক | কীভাবে মাপা হয় | ফাইল |
|---|---|---|
| Source classification accuracy | লেবেল করা URL সেট (gov/news/opinion/presswire/forum/aggregator) | `tests/search/source.test.mjs` |
| Independence detection | কপি/রিপ্রিন্ট → একই origin; আসল ভিন্ন রিপোর্ট → আলাদা | একই |
| Claim verification | ৫টি গ্রাউন্ড-ট্রুথ কেস (সাপোর্ট / ভুল সংখ্যা / স্নিপেট-only / এক-সোর্স / দ্বি-সোর্স) | একই |
| Citation precision | `r9CiteMap`-এর precision (সমর্থিত citation / মোট citation) | একই |
| Contradiction detection | ইচ্ছাকৃতভাবে বিপরীত সংখ্যার জোড়া | একই |
| Regression | আগের ৫৩ + ২০ টেস্ট অপরিবর্তিত পাস | `pipeline.test.mjs`, `providers.test.mjs` |

> **সীমাবদ্ধতা:** কোনো ভেন্ডরের ইন্টারনাল স্কোর নেই, তাই তুলনা করা হয়েছে **ডিজাইন প্যাটার্ন**-এ, সংখ্যায় নয়।
> মডেল-কলসহ end-to-end গুণমান আপনার key দিয়ে যাচাই করতে হবে।
