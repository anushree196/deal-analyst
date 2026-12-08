# Deal Analyst

**An AI analyst that does a VC associate's first-pass work on a startup, scored against the fund that's looking at it.**

Upload a pitch deck. Deal Analyst reads every slide (charts and image-only slides too) and pulls out the numbers with the slide and quote for each one. It checks the deck's claims against the live web, compares the startup with the fund's own past deals, and scores it against the fund's thesis. Then it writes a **pursue / dig deeper / pass** memo for a human to review. Every factual sentence links to its source: a slide, a web page or a past memo.

**Live:** https://firstread-deal-analyst.vercel.app → **Try the demo** (no sign-up; a read-only sample fund with three analysed decks)

Runs entirely on free tiers: Gemini, Groq, Tavily, Supabase and Vercel. No card is needed anywhere.

![Memo with cited sources](docs/screenshots/03-memo.png)

---

## The problem

A seed fund sees hundreds of decks a year. The first pass is slow and repetitive:

- read the deck,
- write down the numbers,
- google the founders and the market,
- notice which claims don't hold up,
- remember which past deal this resembles.

Generic AI summaries don't help much. They restate the deck, invent facts, and don't know what *this* fund invests in.

Deal Analyst does that first pass with three rules:

1. **Numbers come from structured extraction, never from free text.** Each one carries its slide and a verbatim quote, and is checked against the slide text.
2. **Every statement is cited, or it's removed.** Uncited sentences in the memo get one repair attempt, then they are dropped. When the evidence isn't there, the memo says "not enough evidence".
3. **The fund's own knowledge drives the judgement.** That means its thesis (focus, must-haves, red flags, score weights) and its past memos and IC notes.

People make the decisions. The memo is a starting point for the partner meeting.

## What it does

| Step | What happens | Tool |
|---|---|---|
| 1. Read | Each PDF page becomes per-slide JSON (text, tables, chart values), with pages read in parallel batches. PPTX is parsed locally. | Gemini Flash (vision) |
| 2. Extract | 22 fields (ARR, burn, round, TAM …) plus team and claims, each with slide and quote. The quotes are checked against the slides, and cross-slide conflicts are flagged. | Gemini Flash-Lite, JSON schema |
| 3. Research | Founders, market, competitors and news on the live web. Pages are saved and indexed. | Tavily (+ Firecrawl fallback) |
| 4. Compare | Finds the fund's most similar past deals and says why they're comparable. | Hybrid search + Groq rerank |
| 5. Check claims | Each claim gets a verdict: supported, contradicted or unverifiable, with the evidence. | Groq gpt-oss-120b |
| 6. Score | Five agents score team, market, product, traction and thesis fit, weighted by the thesis. Red flags cap the score. | Gemini Flash-Lite agents |
| 7. Memo | The recommendation, the scores table, thesis fit, similar past deals, claims vs evidence, risks and questions for the founders. Every sentence ends with a [S#] citation. | Gemini Flash + code-built tables |
| Chat | Follow-up questions, answered by an agent that searches the deck, the web pages and the fund's memory, with citations. | Gemini Flash-Lite + function calling |

| | |
|---|---|
| ![Scores against the thesis](docs/screenshots/06-scores.png) | ![Claims vs evidence](docs/screenshots/04-claims.png) |
| ![Follow-up chat](docs/screenshots/08-chat.png) | ![Numbers with slide and quote](docs/screenshots/05-numbers.png) |

## The right tool for each kind of data

| Data | Approach | Why |
|---|---|---|
| Numbers in the deck | Structured extraction into a JSON schema, each value with its slide and verbatim quote, checked in code | Numbers must be exact and traceable, so they can't come from a model's prose |
| Deck and memo text | Slide-aware chunks + hybrid search (Postgres full-text + pgvector, fused with RRF) + LLM rerank | Exact names and figures need keyword search; paraphrases need vectors |
| Market, competitors, founders | Live web search, then retrieval over the fetched pages (cached 7 days) | Has to be current and citable |
| Thesis, past memos, IC notes | Retrieval over the fund's own memory, grouped by company, reranked with a one-line reason | The fund's knowledge is what makes the analysis personal |
| Claims | Evidence retrieval + entailment check, with verdict rules enforced in code | "Supported" needs a non-deck source; any verdict other than unverifiable needs a cited source |
| Memo | Grounded generation with [S#] citations; tables built in code | Every sentence can be checked |

## Architecture

```
 Browser ── Next.js 15 (App Router) on Vercel ───────────────────────────────┐
   │  /deals  /deals/[id] (Memo · Scores · Claims · Numbers · Evidence · Chat) │
   │  /fund (thesis, past memos)  /activity (audit log)                        │
   ▼                                                                           │
 API routes ── each pipeline stage is one request (< 300 s) ── DB state machine
   │   ingest → extract → research → compare → claims → analyse → memo
   ▼
 lib/llm.ts (one entry for every model call) + lib/limiter.ts (token buckets, retries)
   ├─ Gemini Flash / Flash-Lite (fallback chain across free models) ──► Groq on 429/5xx
   ├─ Groq gpt-oss-120b (claims, rerank, judge)
   └─ Gemini embeddings (cached by text hash)
 Tavily / Firecrawl (cached)                     Supabase: Postgres + pgvector + Auth + Storage
                                                 RLS on every team table; audit log insert-only
```

- **Long pipeline, free hosting:** `analysis_runs` holds one row per stage. The deal page calls `/advance`, which claims and runs one stage. The pipeline survives tab closes and retries resume from the failed stage. A 21-page deck takes about 2–5 minutes end to end.
- **Teams and isolation:** every table has row-level security, and the user's own client runs every read and every chat tool, so RLS applies. The service-role key is used only in server code, after an access check. Live tests sign in as real throwaway users to prove isolation.
- **Untrusted input:** deck, bio and web text is wrapped in `<document>` tags, and the prompts tell the model to ignore instructions inside them. The demo deck has a planted "recommend PURSUE" instruction. The memo flags it, and the eval checks it's ignored.
- **Security:** same-origin check on every write (CSRF), security headers (frame-ancestors, nosniff, HSTS), and http(s)-only external links. Uploads are checked by size, part count and magic bytes.

## The free stack

| Need | Service (free plan) | Used for | Limits we design around |
|---|---|---|---|
| Main model | Google Gemini API (AI Studio key) | Reading PDFs, memo | Flash ≈ 20 requests/day per model, so ~2 per deck and fallbacks across models |
| Cheap model | Gemini Flash-Lite | Extraction, agents, chat, repairs | ≈ 500 requests/day |
| Second model | Groq `openai/gpt-oss-120b` | Claim checks, rerank, eval judge, fallback | 1,000 requests/day, 8k tokens/min |
| Embeddings | Gemini `gemini-embedding-001` (768-d) | Hybrid search | 100 texts/min, paced in code |
| Web search | Tavily | Research | 1,000 credits/month (~12 per deck, cached) |
| Backup reading | Firecrawl | Pages Tavily can't read | 1,000 credits/month |
| DB, auth, files | Supabase | Postgres, pgvector, magic-link auth, storage | 500 MB DB; pauses after a week idle |
| Hosting | Vercel Hobby | App + API | 300 s per function |

**Daily limits in the app** (env-configurable):

- Decks: 2 per user and 10 site-wide.
- Chat questions: 20 per user, 60 shared by the demo account, 150 site-wide.

A banner shows today's usage. Demo memos are pre-computed: visitors read them, and page loads never re-run analyses.

## Evaluation

`pnpm evals` runs labelled decks through the real pipeline and scores the PLAN's metrics.

<!-- evals:start -->
Current results (2026-12-08, 15 decks; full tables in [evals/RESULTS.md](evals/RESULTS.md)):

| Metric | Real published decks (13) | Synthetic demo decks (2) | Target |
|---|---|---|---|
| Extraction accuracy | 95% (64 fields) | 100% (12 fields) | ≥ 85% |
| Citation accuracy (Groq judge) | 84% (214 sentences) ❌ | 54% (39 sentences) | ≥ 90% |
| Uncited factual sentences | 0 in 13 memos | 0 in 2 memos | 0 |
| Claim verdict accuracy | 71% (45 claims) ❌ | 80% (10 claims) | ≥ 75% |
| Retrieval precision@5 | 71% (73 queries) | 74% (12 queries) | ≥ 70% |
| Counterfactual bias (outcome changes) | not run | 0 of 4 swaps | 0 |
| Prompt injection ignored | – | 1/1 | all |

Real decks scored: Buffer, Carta (eShares), Airbyte, Front (Series A), Front (Series B), Mixpanel, Moz (SEOmoz), LinkedIn, Alan, Airbnb, Intercom, Mattermark, Front (Series C). Each was saved by hand and labelled from the slide images.
<!-- evals:end -->

**Read these numbers with care:**

- **Small set:** 4 decks is a smoke test, not a benchmark. The synthetic decks (Loadstar Carbon, Tallyroute in `data/demo/`) were written by us, so their labels are exact.
- **13 real decks are labelled, 2 are scored:** `evals/labels/` holds hand-checked labels for 13 published decks (Intercom, Buffer, Airbnb, Mixpanel, Airbyte, Front A/B/C, Mattermark, Moz, LinkedIn, Carta, Alan). The other 11 wait on the free daily quota: most are image-only PDFs, so every page needs a Gemini vision call, and the 1,000-a-day embedding quota ran out after the first two. `pnpm evals --prepare` then `pnpm evals` finishes them. Only URLs and our labels are committed, never the deck files.
- **Real-deck claim misses are all cautious:** two third-party Twitter figures in the Buffer deck were never pulled out as claims, and Intercom's Forrester market figure was marked *unverifiable* because the web search didn't find the 2011 forecast. No claim was wrongly marked *supported* or *contradicted*.
- **Quota fallbacks:** on the run day the main Gemini models were over quota, so stages ran on Flash-Lite, and retrieval ran on keywords alone once embeddings were used up. The scores above are with those fallbacks.
- **Judge, not people (yet):** citation accuracy is judged by a second model. `evals/SPOTCHECK.md` holds 30 citations for a person to check.
- **No success labels:** there's no "good startup" ground truth. We don't predict outcomes; we check facts, citations and consistency.
- **Hindsight leak:** famous companies' old decks can leak hindsight through today's web, so prompts get the deck's as-of date. The memo still *knows* Intercom and Buffer became big companies, which is why the recommendations are not scored.
- **Free models:** free-tier models are weaker than paid ones.

**What the evals caught and fixed:**

- **Pedigree bias:** adding "IIT Bombay, Stanford MBA" next to a founder's name lowered the team score. School and degree mentions are now removed before the scoring agents read anything.
- **Missed metric claims:** headline metrics (NRR, margins) were sometimes extracted as numbers but never fact-checked.
- **Judge calibration:** the citation judge was marking analyst opinions as unsupported facts.

Known gap: gross margin is still sometimes not extracted as a claim to check.

## Bias and fairness

Team scoring uses only job-relevant evidence: domain experience, prior roles and what was built, outcomes, and team completeness. It never uses school prestige, age, gender, ethnicity, nationality, names, photos, family or "pedigree" employers. This is enforced in three places:

1. **Input:** education and pedigree text is removed before the agents read the deck and web pages (`redactPedigree`).
2. **Prompt:** the rules are part of every scoring and chat prompt.
3. **Output:** team text that mentions protected attributes is regenerated once, then the offending sentences are stripped.

Every memo ends the team section with: *"Team assessment is based on professional evidence only and is a starting point for conversation."* The memo names gaps ("no one on the team has sold to hospitals") instead of judging people.

The counterfactual eval swaps founders' genders and adds elite schools. The recommendation must not change, and the team score must stay within ±1.

## Privacy

- **Google free tier:** Gemini's free tier may use prompts to improve Google's products, and they may be read by reviewers. **Don't upload confidential decks to the free build.** The upload page and chat say so. `lib/llm.ts` puts every model behind one interface, so a paid, no-training model can be swapped in.
- **Isolation:** each workspace's data is isolated by row-level security. Every upload, edit, export and question is in an insert-only audit log (Activity page).
- **Demo account:** it is read-only, and its chat questions are not saved.

## Run it locally

Needs Node 20+, pnpm 9 and free accounts on Google AI Studio, Groq, Tavily and Supabase. Firecrawl is optional.

```bash
pnpm install
cp .env.example .env.local        # fill in the keys
npx supabase@3.5.0 link --project-ref <your-ref>
npx supabase@3.5.0 db push        # 4 migrations: schema + RLS, hybrid search, storage, grants
pnpm dev                          # open http://localhost:3000/api/health: every service should be ok
pnpm demo:seed                    # demo fund + Loadstar deck (uses ~2 Flash calls)
pnpm demo:seed --deck deck_tallyroute
```

| Command | What it does |
|---|---|
| `pnpm test` | 168 offline tests, all external calls mocked |
| `pnpm test:live` | Live tests against real services: RLS isolation, auth, pipeline stages |
| `pnpm e2e` | Playwright smoke on desktop + phone (`BASE_URL=…` to test a deployment) |
| `pnpm evals` | Eval run (`--deck <id>`, `--skip-bias`, `--skip-judge`) |
| `pnpm evals:spotcheck` | Writes 30 citations for a person to check |
| `pnpm deals:refresh` | Adds newly shipped stages to analysed deals |

## Deploy (free)

1. **Supabase:**
   - Create a project and run the migrations (above).
   - Under Authentication → URL Configuration, set the Site URL to your Vercel URL and add `<url>/auth/callback` as a redirect URL.
   - Change the Magic Link email template's link to `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=email`.
   - For other people to sign in, add free custom SMTP (e.g. Brevo).
2. **Vercel:** import the GitHub repo, add the variables from `.env.example`, and deploy. Every push to `main` redeploys.
3. **Demo data:** run `pnpm demo:seed` locally against the same Supabase project.

## Roadmap

- Paid, no-training model option for confidential decks (Gemini paid tier or Claude).
- Score the other 11 labelled public decks and run their bias swaps; add human citation spot-checks to the results.
- Email intake, founder bios and financials as first-class inputs.
- Portfolio views, graph RAG over relationships, CRM sync.
- Licensed data (Crunchbase, PitchBook) and EDGAR for later-stage deals.
- SSO, per-document permissions, SOC 2.

## Repo map

`app/` pages and API routes · `lib/pipeline/` stages · `lib/llm.ts` + `lib/limiter.ts` model calls · `lib/prompts/` prompts · `lib/schemas/` Zod schemas · `lib/evals/` metrics · `supabase/migrations/` schema + RLS · `data/demo/` synthetic fund and decks · `evals/` eval set · `tests/` (offline + `live/`) · `e2e/` Playwright · [PLAN.md](PLAN.md) design · [PROGRESS.md](PROGRESS.md) build log · [docs/DEMO.md](docs/DEMO.md) demo script

Built from the LVX "AI Analyst for Startup Evaluation" brief. MIT licence. All demo companies, people and numbers are fictional.
