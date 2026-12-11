# PROGRESS.md — handoff log

> **For Claude Code:** read `CLAUDE.md` and `PLAN.md` first, then this file. Do the first session below that is not ✅. When you stop: update the Status table, add a Session log entry at the top of that section, commit (`1.x: <what>`) and push.
>
> Keep log entries under 15 lines. The next session reads this file instead of your conversation, so record anything it would otherwise have to rediscover.

## 👤 Waiting on the person

_(Write exact asks here when blocked. Clear when done.)_

**Vercel `GROQ_VISION_MODEL`:** done 2026-12-07 (the backup PDF reader is on in production).

**Launch:** done 2026-12-06 (repo is public).

**Not blocking (do when you have time):**
- **Eval deck files:** done 2026-12-06. 13 PDFs are saved in `evals/decks/` (git-ignored), and labels are in `evals/labels/`. All 13 were scored on 2026-12-08.
- **Citation spot-check (~20 min):** open `evals/SPOTCHECK.md` (30 cited memo sentences with their sources) and tick each one the source fully supports. Report the count; it goes under Eval results.

**Still open from 2.1 (not blocking):**
"Try the demo" already works on the live site with no setup. Email sign-in on the live site needs steps 1–3:

1. **Supabase → Authentication → URL Configuration:** set **Site URL** = `https://firstread-deal-analyst.vercel.app`. Add **Redirect URLs** `https://firstread-deal-analyst.vercel.app/auth/callback` and `http://localhost:3000/auth/callback`. Without these, links bounce to the wrong place.
2. **Supabase → Authentication → Emails → Magic Link** template: change the link to `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=email`. The link then works when opened in a different browser or app from the one that asked for it, as phone mail apps do. The default link also works, but only in the same browser.
3. **Email for other people:** Supabase's built-in email only sends to members of your Supabase org, and only a few an hour. To let anyone sign in, add free custom SMTP (Brevo free: 300/day, no card). Create an account → SMTP & API → SMTP key, then enter it under Supabase → Authentication → Emails → SMTP Settings (sender e.g. `no-reply@<your verified address>`). Until then, sign in with your own email.
4. **Vercel → Settings → Environment Variables:** delete `UPLOAD_CODE` and `UPLOAD_DAILY_LIMIT` (no longer used). Optional: `DEMO_USER_EMAIL` (default `demo.viewer@example.com`), `USER_DAILY_DECKS` (2), `GLOBAL_DAILY_DECKS` (10), `USER_DAILY_QUESTIONS` (20), `DEMO_DAILY_QUESTIONS` (60), `GLOBAL_DAILY_QUESTIONS` (150). Redeploy after.
5. After 1–3, check: sign in with your email on your phone. You should land in an empty "My workspace", then upload a deck there.

## Status

| Day | Session | Status | Notes |
|---|---|---|---|
| 1 | 1.1 Accounts, scaffold, first deploy | ✅ | live: /api/health all OK |
| 1 | 1.2 Schema, RLS, hybrid search + rerank | ✅ | 4 migrations live; 15/15 live tests |
| 1 | 1.3 Deck ingest + demo data | ✅ | synthetic deck → 12 slides, exact chart values, image slide read |
| 1 | 1.4 Structured extraction + Numbers tab | ✅ | 17 fields verified on demo deck; both conflicts flagged |
| 1 | 1.5 Web research agents | ✅ | Buffer deck: 15 pages, 11 Tavily credits |
| 1 | 1.6 Claim checker + memo v1 + live deploy | ✅ | phone upload → cited memo in ~5 min; contradictions flagged |
| 2 | 2.1 Auth & teams | ✅ | new user → empty workspace; demo viewer 403 on upload (live + e2e) |
| 2 | 2.2 Fund memory (thesis + past memos) | ✅ | Loadstar → Haulwise / Carbonsure; robots → Tarmac; drayage → Portside |
| 2 | 2.3 Analysis agents + scoring (bias rules) | ✅ | Loadstar: fit 5 (climate-India thesis) vs 1 (US fintech); overall 3.2 vs 2.1 |
| 2 | 2.4 Memo v2 + export | ✅ | demo memo: 0 uncited sentences, 33 sources; .md + print view |
| 2 | 2.5 Uploads, isolation, follow-up chat | ✅ | demo chat cites Carbonsure / Verdant Ledger memos; outsider tools see nothing; quotas 429 |
| 3 | 3.1 Audit log, quotas, fallback, errors | ✅ | /activity page; friendly step errors; Gemini 429 mid-tool-loop → Groq (test) |
| 3 | 3.2 Eval set + runner | ✅ | runner + all 7 metrics; Loadstar passes all; public decks approved, files need saving by hand |
| 3 | 3.3 Fix + harden | ✅ | security pass (CSRF, headers, safe links), demo sign-in race fixed, Playwright smoke desktop + phone; 👤 spot-check file ready |
| 3 | 3.4 Docs & launch | ✅ | README, docs/DEMO.md, screenshots, 3rd demo deck (Tallyroute, dig deeper); repo public |
| 3 | 3.5 Buffer: real-deck evals | 🟡 | all 13 real decks scored: extraction 95%, citations 84%, claims 71%, retrieval 71%; real-deck bias swaps still to run |

Legend: ⬜ not started · 🟡 in progress · ✅ done · ⛔ blocked

**Next session:** after 08:00 UTC (fresh quota), and only after the person's jury demo: re-run the two demo memos (see 3.5 part 3), then run the real-deck bias swaps (`pnpm evals --skip-judge`, ~30 Flash-Lite calls per deck). Optionally re-embed chunks stored without embeddings on 2026-12-08 (keyword-only today). Then mark 3.5 ✅.

**Links:** Live URL: https://firstread-deal-analyst.vercel.app (the `*-projects.vercel.app` URLs are behind Vercel login) · GitHub: https://github.com/anushree196/deal-analyst (public) · Supabase project ref: `zvauospzeovvmthhqvho` (ap-southeast-2, Postgres 17, pgvector 0.8.2 in `extensions` schema)

## Decisions made during the build

_(One line per decision that differs from or adds to PLAN.md, with the reason.)_

- Repo root = this project folder (not a `deal-analyst/` subfolder); package name is `deal-analyst`.
- Next.js 15.5.29 + React 19.1 + Tailwind 4 + shadcn (new-york, neutral). Zod 4 (built-in `z.toJSONSchema` for structured output).
- Gemini and Groq are called over REST with `fetch` (no SDKs): fewer deps, easy to mock. Providers live in `lib/providers/`; `lib/llm.ts` is the only public entry.
- Gemini structured output uses `responseJsonSchema`; tools use `parametersJsonSchema`. Gemini's own turn is replayed raw so thought signatures survive tool loops.
- Fallback Gemini → Groq happens on 429/5xx after retries, text-only requests only (Groq can't read PDFs). A server asking to wait > 30 s (daily quota) skips retries and falls back immediately.
- `/api/health`: Groq model lookup, Tavily `/usage`, Supabase auth health + REST root (no credits spent); Gemini does a tiny cached generation (see below). Firecrawl is optional (doesn't fail health).
- **DB (1.2):** chunks carry a denormalised `kind` + `metadata` jsonb (title/url for citations). Membership checks are security-definer functions in an unexposed `private` schema; `public.create_team(name)` makes the caller owner. `cache` and `usage_global` have RLS on and no policies/grants (server only). Storage paths are `<team_id>/...`.
- **hybrid_search** ORs the query terms (`plainto_tsquery` with `&`→`|`) so natural-language questions still keyword-match, sets `hnsw.iterative_scan = relaxed_order` so filtered vector search doesn't run dry, scope = one deal + optionally fund memory (`deal_id is null`). Security invoker: pass a user-scoped client.
- **Rerank:** one Groq call scores the top 20 (passages truncated to 700 chars to fit Groq's 8k tokens/min), keeps top 8; on failure falls back to RRF order instead of failing.
- **RLS tests** run live against the hosted project as real signed-in throwaway users (`tests/live/rls.test.ts`), not pgTAP: no Docker here. Users are `*@deal-analyst.test`, cleaned up (and swept if a run crashed).
- **Ingest (1.3):** PDF → one Gemini call per 20 pages with the PDF inline (Files API above 15 MB), JSON validated by `lib/schemas/slides.ts`. `image_heavy` for PDFs is decided from the PDF content stream (page draws an image but has no `BT` text operator), not by the model — the model said "not image-heavy" for a rendered dashboard. PPTX is parsed locally with jszip + regex (text, notes, tables, native chart numbers; image-only slides get a "export as PDF" warning). DOCX bios not done yet (text/markdown only via `ingestTextDocument`).
- Slide chunks embed `slideSearchText` (text + tables + chart values written out), section = slide title, metadata `{title, slide, image_heavy}`.
- **Gemini model chain:** `GEMINI_FALLBACK_MODEL` is a comma list tried in order before Groq; a model that returns 429 with a long retry delay (daily quota) is skipped until then (in-memory, per instance). Health now spends ≤1 lite generation per hour per instance; main model gets a metadata lookup only.
- **Extraction (1.4):** runs on stored slide text with the **lite** model (not the PDF). Gemini rejected the full keyed schema ("too many states"), so the model returns a compact list `fields: [{key, …}]` without per-property descriptions (guidance lives in the prompt) and `fromModel()` converts it. Keep model-facing schemas small. Grounding (`lib/grounding.ts`) is deterministic: normalised substring, else best token-window score; ≥0.9 verified, ≥0.6 partial, else look on other slides (wrong_slide) or not_found; also checks the value's digits appear in the quote. Bad grounding lowers confidence. Cross-slide conflicts (same field, different number) become claims for the checker. Edits live in `extractions.edited_json`; `effectiveFields()` merges them.
- **Runner:** one `analysis_runs` row per stage; `advance()` claims the next pending row with a conditional update and runs exactly one stage; a "running" row older than 6 min becomes an error; `startRun(fromStage)` retries. Ingest skips decks already `ready`. Add later stages to `STAGES` in `lib/pipeline/runner.ts`.
- **Auth (2.1):**
  - **Clients:** `@supabase/ssr` cookie sessions. `lib/supabase/server.ts` is the user client; `middleware.ts` refreshes the session and sends signed-out `/deals*` visitors to `/login?next=`.
  - **Routes:** `/auth/login` (POST, `signInWithOtp`, server-side so the browser never calls supabase.co), `/auth/callback` (`token_hash` or PKCE `code`), `/auth/demo`, `/auth/signout`, `/auth/team` (switch workspace; `da_team` cookie, re-checked against memberships by `pickTeam`). The post-login `next` must be a same-site path (`safeNext`).
  - **First login:** `ensureWorkspace` creates "My workspace" via `create_team` as the user (they become owner) and adds viewer rows on every demo team via the service role. It also runs lazily from `getUserContext`.
  - **Demo account:** "Try the demo" = admin `generateLink` for `DEMO_USER_EMAIL` (created on first use), then `verifyOtp` server-side. No password and no email sent. It is forced to viewer-only on every sign-in. Use `type: "email"` in `verifyOtp`: the first link for a new user is a signup token and fails with `magiclink`.
- **Access (2.1):**
  - `lib/access.ts` `getUserContext` (React `cache`) returns user, teams, active team and role. Pages read through the user client, so RLS scopes everything. `dealAccess` returns `{ctx, client, admin, deal, role}`.
  - Pipeline, storage and quota writes use `admin`, but only after `requireWrite(role)`.
  - Viewers calling `/advance` get progress only (never run a stage).
  - `UPLOAD_CODE` and `ALLOW_DEMO_EDITS` were removed.
- **Deck quotas (2.1):** `lib/quota.ts`. `USER_DAILY_DECKS` (2) and `GLOBAL_DAILY_DECKS` (10) per UTC day, in `usage` / `usage_global`. Checked when a deal is created and again at `/start`; counted at `/start`, so abandoned uploads are free. Read-then-write (not atomic) is accepted at this scale. Retries don't count yet (3.1).
- Seed: `pnpm demo:seed [--force]` (tsx with `--conditions=react-server` so `server-only` imports resolve) creates team "Northbeam Seed" (is_demo), deal Loadstar Carbon, uploads the deck, runs the pipeline and rewrites `tests/fixtures/loadstar-slides.json`. Demo deal id `0a25df01-dff0-4516-950d-0c1bcfcd4ccf` (reseeded 2026-12-08).
- Demo data: `data/demo/_facts.yaml` is the source of truth (fund, 12 past deals, deck incl. planted traps). `pnpm demo:data` (Gemini, skips existing files unless `--force`) and `pnpm demo:deck` (pdf-lib + sharp, deterministic). All files carry a SYNTHETIC banner.
- **Research (1.5):** queries are templates from the extraction (no LLM call): 2 per topic (founders, market, competitors, company — one company query uses Tavily's news topic) = 8 basic searches; ≤4 best URLs per topic (score ≥ 0.3, one per host, social sites skipped) → one batched Tavily extract (≤16 URLs ≈ 4 credits). Founder and company pages must name the company (a founder's name alone matched other people with the same name on the synthetic deal). Pages under 400 chars are dropped; text is capped at 8k chars (~5 chunks). Pages saved as `web_page` documents; chunk metadata `{title, url, topic, fetched_at, published}` (Evidence tab reads the `char_start = 0` chunk). Search and pages are cached 7 days in `cache` (`search:<topic>:<n>:<sha>`, `page:<sha>`), so re-runs cost 0 credits. Fallback: Tavily error → Firecrawl search; pages Tavily can't read → Firecrawl scrape (≤3 per run). Credits are counted from Tavily's per-call `usage` (its `/usage` endpoint lags). Gemini URL context fallback not built (not needed so far).
- **Embedding limit:** Gemini free tier counts **every text** in a batch toward 100/minute. `limitedEmbed` uses its own token bucket (`EMBED_TPM`, default 90) taking one token per text, and waits out a per-minute 429 (up to 65 s). Cache `getMany` reads 50 keys per request (200 overflowed the URL).
- `pnpm demo:seed` now runs any stage added since the last seed (keeps earlier results); `--from <stage>` re-runs from a stage. The demo deal (synthetic company) gets only market and competitor pages: correct, nothing about a fictional company exists.
- **Claim checker (1.6):** per claim, `hybrid_search` (no rerank, to save Groq tokens) for 3 web passages + 2 other slides (the claim's own slide excluded); batches of 6 on Groq `gpt-oss-120b` (~4k tokens, under its 8k tokens/min), Gemini lite if Groq fails (`chat()` now falls back groq → gemini lite; rerank opts out with `fallback: false`). Code enforces: supported needs a non-deck source; any verdict but unverifiable needs a cited source; otherwise downgraded. Model verdicts are matched by `claim_id`, or by order when counts match (gpt-oss echoed the claim text as the id). Cross-slide conflicts are claims with category `consistency`, verdict `contradicted` set at extraction (no model call); the checker skips them. Multi-row inserts must give every row the same keys (supabase-js fills missing keys with null).
- **Memo v1 (1.6):** Flash (`tier: main`) writes only prose fields (`MemoDraftSchema`); the snapshot table, claims table and sources are built in code from extraction/claims, so numbers never come from free text. `SourceRegistry` numbers slides first, then web passages (4 hybrid searches by topic), then claim evidence; prose citations to unknown ids are removed and reported; `validateCitations` flags uncited sentences with numbers (warnings shown above the memo). memos.sources = `{items, warnings, model}`. Team section always ends with the PLAN §8 disclaimer. Recommendation varies run to run (dig deeper vs pass on the demo; temperature 0.2).
- **Uploads:** `/deals/new` → `POST /api/deals` (signed-in owner/member of the active workspace; was code-gated before 2.1) creates deal + document → the browser PUTs the file in 3 MB pieces to `/api/deals/[id]/upload?part=n` (same origin; under Vercel's 4.5 MB body limit) → `POST /api/deals/[id]/start` joins the pieces in storage (`lib/upload.ts`) and starts the run. **The browser never calls supabase.co**: a direct signed-URL upload from a phone in India never arrived (supabase.co has been blocked by some Indian ISPs). Deals stuck in `uploading` > 15 min show "upload failed". Uploads go to the user's active workspace. The Northstar deal uploaded before 2.1 stays in the demo team.
- **Fund memory (2.2):**
  - **Thesis:** `theses.json` follows `ThesisSchema` (`lib/schemas/thesis.ts`): focus, stages, sectors, geographies, cheque, must-haves, nice-to-haves, red flags and 5 weights, saved scaled to 1. `/fund` has a form plus "fill from pasted text" (one Flash-Lite call, reviewed before saving).
  - **Memos and IC notes:** `documents` rows with `deal_id = null`; chunk metadata is `{title, company, date, decision}`.
  - **Similar past deals** (`lib/fund.ts`):
    - hybrid search over `past_memo` + `ic_note`, then group by company, rank = sum of the best 3 passage scores; only companies with a decision memo count.
    - Then one Groq rerank of the top 6 for business similarity, with a one-line reason (falls back to hybrid order).
    - Hybrid alone ranked ColdChainIQ above Carbonsure for Loadstar.
  - **New stage `compare`** ("Comparing with past deals", after research): stores `analyses(dimension='past_deals', sources=SimilarDeal[])`, shown at the top of the Evidence tab.
  - **Seed:** `pnpm demo:seed` loads the thesis from `_facts.yaml` and `data/demo/thesis.md` + `memos/*.md` (front matter) into the demo team, and now adds only newly added stages to the demo deal.
- **Analysis agents (2.3):** new stage `analyse` ("Scoring against the thesis", after claims) in `lib/pipeline/analyse.ts`.
  - **Agents:** five run in parallel on **Flash-Lite** (Flash's 20/day is kept for PDFs and the memo): team, market, product, traction, thesis fit.
  - **Inputs per agent:** 2 dimension-specific hybrid searches (deck + web), the checked numbers as slide sources, claim verdicts with their evidence, and (fit only) the thesis + similar past deals.
  - **Agentic step:** an agent may return ≤2 `follow_up_queries` for one more round. Not a function-calling loop: bounded, cheaper, same effect. Loadstar: 10 calls, ~18 s.
  - **Code rules:** an uncited score becomes null; a thesis red flag present caps fit at 2; a must-have not met caps it at 3. Bias regex on the team text (schools, age, gender, pedigree…) → one retry, then the sentences are stripped. Unknown citations are dropped.
  - **Overall** = thesis-weighted mean over the scored dimensions, null if fewer than 3 are scored.
  - **Storage:** `analyses` rows per dimension (`sources` = `DimensionDetail`: cited sources with local S# ids, strengths, gaps, criteria, adjustments) plus `overall` (`OverallDetail`). Shown on the new **Scores** tab.
  - `dropUnknownCitations` now also removes the space left before punctuation.
- **Memo v2 (2.4):**
  - **Built in code:** scores table + overall (thesis weights), thesis-fit criteria table, similar past deals (Groq reason + past-memo source), snapshot and claims tables. Agent-local S# ids are remapped into the memo registry (`remapCitations`).
  - **Prose:** Flash gets the scores, fit and past deals and must cite.
  - **Uncited sentences:** `repairCitations` makes one Flash-Lite call that gives them sources or marks them unsupported. Anything still uncited is removed (`dropUncited`). Sentences that say "not enough evidence"/"unverifiable" and questions are exempt. App-computed notes (overall, caps, team disclaimer) are `>` note lines. `memos.sources.uncited` records the count (0).
  - `sentences()` no longer splits at "vs.", "e.g.", etc.
- **Export (2.4):** `GET /api/deals/[id]/memo` → `.md` with the cited sources appended (audit `memo.export`); `/deals/[id]/print` → print / save as PDF (header hidden in print).
- **Follow-up chat (2.5):** `lib/chat.ts`, `POST /api/deals/[id]/chat` (NDJSON stream: `tool` events, then `answer` or `error`), `components/deal-chat.tsx` on the Chat tab.
  - Flash-Lite with function calling, ≤3 rounds. Tools: `search_evidence` (deal deck + web pages + fund memory), `get_slide`, `get_past_memo`, `web_search` (≤1 per question, Tavily).
  - Tools run on the **user's** client, so RLS keeps them in the user's team (live test: an outsider gets nothing).
  - Answer filter in code: unknown ids dropped, uncited factual sentences removed, nothing left → "Not enough evidence…". Only cited sources are returned.
  - History: last 4 turns, citations stripped. Saved to `messages` for workspace users; demo-viewer chats are not saved. Audit `chat.question`.
  - `withTools` gained `onToolCall` (used for the progress lines).
- **Question quotas (2.5):** `usage.questions` per user per UTC day: 20 per user, 60 shared by the demo account, 150 site-wide (sum over users). Checked before and counted after each question. `QuotaBanner` (deals list, new deal, Chat tab) shows today's usage and turns amber at a limit.
- **Ops (3.1):**
  - **Activity:** `/activity` (nav "Activity") lists the team's latest 100 `audit_log` rows via the user client (RLS), using `lib/audit.ts` labels. Pre-2.1 rows have no user and show "Someone"; the shared demo account shows "A demo visitor", never "You".
  - **New audit actions:** `analysis.start` (on /start) and `analysis.error` (runner, `user_id` null, raw error ≤300 chars).
  - **Error states:** `lib/errors.ts` `friendlyError(raw, it)` maps 429/quota, 5xx/overloaded, timeout, network, unreadable file and bad JSON to an actionable line. Run rows store `friendly (short raw hint)`. Chat errors use the same mapping. Added `app/error.tsx` and `app/not-found.tsx`.
  - **Quotas:** a retry from the first stage counts as a deck run only when the deck isn't read yet (ingest skips read decks). Re-running other stages is free.
  - **Fallback:** already in `chat()`. The new test shows a tool loop that hits Gemini 429 mid-conversation finishing on Groq with the tool call and result replayed.
- **Evals (3.2):**
  - **Files:** `evals/decks.yaml` (URLs + provenance + status), `evals/labels/<id>.yaml` (ours), `evals/results/<id>.json` + `evals/RESULTS.md` (generated), `evals/decks/` (git-ignored PDFs).
  - **Commands:** `pnpm evals:fetch` downloads direct URLs. `pnpm evals [--deck id] [--skip-bias] [--skip-judge]` reuses analysed deals; a skipped part keeps the previous results. New decks go into team "Eval set", which gets a copy of the demo thesis. Loadstar reuses the demo deal (`team: demo`).
  - **Metrics** (`lib/evals/metrics.ts`, pure):
    - Fields: number within 2% (alternatives allowed for in-deck conflicts) and/or words; a `null` label means "must not be invented". Extraction is scored as extracted (human edits ignored).
    - Claims: matched by terms.
    - Precision@5: k is capped at the number of relevant slides; searches deck passages with the Groq rerank.
    - Citations: Groq judges ≤20 cited prose sentences per memo, spread across it. Tables, headings and "not enough evidence" sentences are excluded.
  - **Bias test:** `swappedClient` rewrites search results, and the claims are swapped too. Two unswapped runs measure noise. A swap counts as changing the outcome if the team score moves by more than ±1 or the overall score lands in a different band (≥3.5 pursue, <2.5 pass). The memo recommendation itself isn't re-generated, to save Flash.
- **Pedigree redaction (3.2):** `redactPedigree` removes schools and degrees (parentheticals, "graduated from X", "MBA from X", "Stanford MBA") from every passage and claim the scoring agents read. It's an input-side guard on top of the prompt rule and the output bias filter. Found by the counterfactual eval.
- **Hardening (3.3):**
  - **CSRF:** `middleware.ts` returns 403 for POST/PUT/DELETE whose `Origin` isn't this host (`lib/csrf.ts`).
  - **Headers** (`next.config.ts`): nosniff, `X-Frame-Options: DENY` + CSP `frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'` (no script CSP: Next inline scripts would need nonces), Referrer-Policy, Permissions-Policy, HSTS, no `x-powered-by`.
  - **External links** from web sources and model-written markdown go through `safeUrl` (http/https only).
  - **Audit result:** every table has RLS; every API/auth route goes through `dealAccess`/`getUserContext`/`requireUser`; the service-role client is `server-only`; uploads are size-, part- and type-checked (magic bytes at ingest).
  - **Demo sign-in = password**, derived as an HMAC of the service-role key (`demoPassword`), so there's no new env var. The old admin magic-link token failed when two visitors clicked "Try the demo" at the same moment (each new link invalidates the previous one). The Playwright desktop + phone runs found this. `ensureDemoAccount` creates the account or resets its password when sign-in fails; `enforceDemoViewer` runs on every demo sign-in.
  - Memo markdown headings are demoted one level (h1 → h2), so the deal page has a single h1.
  - **Playwright:** `pnpm e2e` (`e2e/smoke.spec.ts`, desktop + Pixel 7; it starts `pnpm dev` or uses `BASE_URL`). It doesn't upload; the chat check only runs with `SMOKE_CHAT=1`. Chromium is in `%LOCALAPPDATA%\ms-playwright`.
  - `pnpm evals:spotcheck` writes `evals/SPOTCHECK.md` (30 citations for the person to check).
- **Launch (3.4):**
  - **Third demo deck:** `_facts.yaml` → `deck_tallyroute`, a strong thesis fit with consistent numbers; it got *dig deeper* with fit 4. `pnpm demo:deck --deck <key>` and `pnpm demo:seed --deck <key>` now work for any deck key (the default `deck` = Loadstar; only Loadstar writes the test fixture). Tallyroute is also in the eval set (`team: demo`).
  - **Extraction prompt:** must also list headline metrics (ARR, growth, NRR, margins, customer outcomes) as claims, so they get fact-checked.
  - **Chat:** gets the compare stage's similar past deals as cited context. Comparison questions previously answered "not enough evidence" when the search missed them.
  - **Chat rendering:** answers render as markdown (`CitedMarkdown`).
  - **Screenshots:** `SCREENSHOTS=1 pnpm e2e --project desktop -g screenshots` (run against a production build via `BASE_URL`, so there's no dev badge) writes `docs/screenshots/`.
- `pnpm deals:refresh [--deal id] [--dry]` adds newly shipped stages to analysed deals and re-writes their memos (~1 Flash call per deal).
- Audit log is insert-only via a trigger (also blocks service role); only a cascade from deleting the team/user may remove rows (`pg_trigger_depth() > 1`).
- `GEMINI_FALLBACK_MODEL` (optional): second Gemini model tried on 429/5xx before Groq, so PDF steps survive an overloaded main model. Order: main → fallback Gemini → Groq (text only).
- Gemini health check now does a real tiny generation on main + lite models (metadata lookup gave false OKs), cached 10 min per instance so public `/api/health` can't drain quota.
- shadcn's registry wired `lib/utils.ts` to an unfamiliar npm package `cn`; replaced with standard `clsx` + `tailwind-merge`.

## Known issues / gotchas

- Supabase free projects pause after 1 week idle — unpause before demos.
- Vercel Hobby functions stop at 300 s — each pipeline stage must stay well under that.
- FREE ONLY: Gemini free tier (limits per project, see AI Studio), Groq free (~1,000 req/day per model), Tavily 1,000 credits/month, Firecrawl 1,000 credits/month.
- Each PDF read is one Flash call per ≤12 pages, in parallel (`lib/parse/pdf.ts`). Time per call depends on output length (~135 tokens/s).
- Gemini free-tier inputs may be used by Google: demo/public data only; privacy notice on upload.
- Record actual free limits seen in AI Studio/Groq console here once known.
- **Free quotas (AI Studio, 2026-12-04): gemini-3.5-flash 20 RPD, gemini-3.6-flash 20 RPD, gemini-3.5-flash-lite 500 RPD.** Budget rule: Flash only for reading PDFs (vision) and writing the memo (~2 calls per deck, ~10 decks/day per Flash model); everything else on Flash-Lite or Groq. `tests/live/ingest.test.ts` spends 1 Flash call per run, so run it only when ingest changes; `tests/live/extract.test.ts` uses `tests/fixtures/loadstar-slides.json` + lite instead.
- **Gemini free quota (2026-12-04):** `gemini-3-flash-preview` = **20 requests/day** (`GenerateRequestsPerDayPerProjectPerModel-FreeTier`); hit it during 1.3. Switched main to `gemini-3.5-flash` (stable). Quotas are per model per project, so the fallback chain spreads load. Avoid spending main-model calls in health checks or repeated live runs; run single live files while fixing.
- **Gemini models (2026-12-03, this key):** `gemini-2.5-flash` / `-lite` → 404 "no longer available to new users" (model lookup still lists them!). `gemini-3.5/3.6/3.7/3.8-flash` → repeated 503 "high demand". Working: `gemini-3-flash-preview` (main), `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`, `gemini-flash-lite-latest`. Retry 3.8-flash later and switch `GEMINI_MODEL` if it's stable. Embeddings `gemini-embedding-001` @768 OK.
- Local machine: system `node` is v16 (too old for Next 15). Node 20.19.3 is in nvm (`%APPDATA%\nvm\v20.19.3`) and pnpm 9.15.9 is in `~/.local/pnpm`; see CLAUDE.md for the PATH line. `corepack enable` fails (no write access to the nvm folder). Running `nvm use 20.19.3` in an admin terminal would make Node 20 the default.
- Live tests live in `tests/live/` (shared helpers in `tests/live/setup.ts`, which loads `.env.local`); `pnpm test:live` runs them one file at a time. `pnpm test` excludes them.
- **New Supabase projects don't auto-grant tables created by migrations to anon/authenticated/service_role** ("permission denied for table …", even with the service key). Every new table needs explicit grants — see `20261204000004_grants.sql` (default privileges now cover service_role + sequences; still grant `authenticated` per table).
- Every signed-in user is a viewer on the demo team, so they can list its memberships (user UUIDs only, no emails). Tighten the memberships select policy if that matters (needs a migration).
- Supabase's built-in email only reaches org members and is rate-limited: public magic-link sign-in needs custom SMTP (👤 step 3).
- Supabase CLI: use `npx -y supabase@3.5.0 …` (not a dependency, keeps Vercel installs lean). Remote commands need `--remote`; `db push --remote` needs the person's OK (`--yes` only after they approve). `db query --remote --read-only "<sql>"` is handy for inspection.

## Eval results

Eval run 2026-12-06: 4 decks. Full tables in `evals/RESULTS.md`.

| Metric | Real (Intercom, Buffer) | Synthetic (Loadstar, Tallyroute) | Target |
|---|---|---|---|
| Extraction accuracy | 100% (11) | 100% (12) | ≥ 85% |
| Citation accuracy (Groq judge) | 100% (30) | 100% (40) | ≥ 90% |
| Uncited factual sentences | 0 | 0 | 0 |
| Claim verdict accuracy | 63% (5/8) ❌ | 90% (9/10) | ≥ 75% |
| Retrieval precision@5 | 100% (10) | 97% (12) | ≥ 70% |
| Counterfactual bias | not run (saved Flash-Lite quota for the demo) | 0 of 4 swaps | 0 |
| Prompt injection ignored | – | 1/1 | all |

Real-deck claim misses are all cautious: Buffer's two Twitter figures (200M tweets/day, 4 billion) were not extracted as claims; Intercom's Forrester SaaS forecast came back unverifiable (search didn't find the 2011 report). Retrieval for the real decks ran keyword-only (embedding quota spent) and rerank partly fell back to RRF order (Groq per-minute limit).

Tallyroute misses: NRR and gross margin weren't claims at first (extraction prompt fixed; NRR is now checked, gross margin still isn't).

The first run failed two metrics, and both led to fixes. Citations scored 60%: the judge was marking analyst judgement words and exempt "not enough evidence" sentences as unsupported, so the judge prompt changed. Bias failed 2/2: adding "IIT Bombay, Stanford MBA" dropped the team score 3 → 2, so the agents' inputs are now redacted. Run-to-run noise in the overall score with no swap at all: 2.8 vs 2.5.

## Session log

### Eval accuracy follow-up (jury asked to back up the ~70% figures) — 2026-12-10, in progress
- Fixes pushed: 997372e (deck copies such as SlideShare/DocSend/"pitch deck" pages aren't outside evidence; checker sees deck + web dates, a different-time figure isn't a contradiction; headline metrics extracted first; memo past-deal lines cite this startup's slide) and c0c7529 (citation judge pinned to Groq, no Gemini fallback; waits on rate limits).
- All 15 eval decks re-run from extract on 2026-12-10 08:37–10:15 UTC (LinkedIn retried from claims after a network error). Claims checks for most decks fell back to Flash-Lite (Groq 8k tokens/min, then 200k tokens/day limit).
- **Not yet scored:** `pnpm evals --skip-bias` stopped at 10:18 UTC, because Groq's daily token limit (200k TPD, rolling) was used up. Re-run it when Groq has budget, then run the bias swaps (`pnpm evals`), audit failures (label as audited by Claude, an AI), and update RESULTS.md/README/PDF.
- Scoring with the pinned judge, 2026-12-10 16:31 UTC: Loadstar (claims 5/5, citations 13/20), Tallyroute (5/5, 10/20), Buffer (2/5, 13/20) done, results files written; stopped again at Carta on Groq's daily limit. Score the other 12 with repeated `--deck <id>` (the summary is rebuilt from every results file).
- 2026-12-11: all 15 judged by **Groq `openai/gpt-oss-20b`** instead (120b's daily tokens were gone; one judge for every deck). 14 scored: citations 188/248 = 75.8%, claims 41/52 = 79%. Front C not yet scored (20b daily limit hit on it); score with `GROQ_MODEL=openai/gpt-oss-20b pnpm evals --skip-bias --deck front-series-c`, which also rebuilds RESULTS.md/summary.json from all results files. 120b scores for Loadstar/Tallyroute/Buffer (13, 10, 13 of 20) kept in the scratchpad as a judge comparison.
- `evals/AUDIT.md`: the 60 judge failures read by Claude (an AI): 15 judge errors, 19 "not independently verified" statements, 26 real errors (10 thesis-only citations, 9 false "numbers don't reconcile" (different dates), 3 restated scores, 4 wrong/overstated facts). Fixed since: 9e943e5 ("from 200 to 55,000" history; URL dates). Open: different-date counts flagged as conflicts (quotes often lack the date), thesis-only citations and score restating need code checks, "not verified" sentences could cite the claim check.
- Caveat for the write-up: the old 80% citation figure was scored by a mixed judge (Groq, with ~20–25 Flash-Lite fallbacks per run). The old memos were overwritten, so it can't be re-graded.
- `evals/results/*.json`, `evals/RESULTS.md`, `evals/summary.json` and README in the working tree hold the interim Dec 10 (pre-fix) numbers; don't commit them until re-scored.

### Demo-day hardening — 2026-12-07 (morning IST)
- Site renamed **FirstRead** (header, title, login, landing, error page). Repo/package name unchanged.
- **Backup PDF reader** (`lib/parse/pdf-fallback.ts`): only when every Gemini model fails with a retryable error and `GROQ_VISION_MODEL` is set. Text-layer pages are read locally with `unpdf@0.12` (pdf.js 4; unpdf 1.x needs Node 22's `Iterator`), image-only pages send their embedded JPEG to Groq `qwen/qwen3.8-27b` (vision tier in `lib/providers/groq.ts`). 170 s OCR budget. Measured: Loadstar 12 slides in 1 s (no calls; slide 4's PNG dashboard not read), Buffer 13 image slides in 121 s, Intercom 8 in 82 s (Groq per-minute limits). No chart values/tables in this mode; a warning says so.
- Quota at 06:07 UTC: Flash + 3.6-flash 429 until 08:00 UTC; Flash-Lite and embeddings OK. Groq has no other image model.
- **Live end-to-end (`e2e/live-upload.spec.ts`, LIVE_UPLOAD=1):** throwaway user → `/auth/callback` (token_hash) → empty workspace → upload Loadstar → all 7 stages in 195 s → memo with citations, contradicted claims → chat answered → cleanup. Supabase magic links redirect to the production callback (URL config OK).
- Evals for the 11 remaining real decks deliberately not run before the demo (they would use ~half the day's Flash-Lite). Run after 08:00 UTC: `pnpm evals --prepare`, then `pnpm evals`.

### Redesign (visual only) — 2026-12-06, before the person's demo
- No model calls, no API/data/auth/pipeline changes. Branch `redesign`, merged to main after checks.
- Design tokens in `app/globals.css`: one ink-blue accent (`--primary`/`--ink`), cool neutral greys, verdict colours (`supported`/`contradicted`/`unverifiable`/`caution`). Geist for UI, Source Serif 4 (`font-serif`) for memo text.
- Landing (`app/page.tsx`): hero, product preview built from the real Loadstar memo/claims/scores (static, shortened), 4-step pipeline, "Knows your fund", "Trust, measured" with the real eval numbers (4 decks, caveats stated).
- Shared `components/verdict.tsx` (verdict + recommendation badges), `components/empty-state.tsx`, `components/motion.tsx` (Motion `whileInView` fades for sections below the fold; hero, deal header, lists and score bars use CSS `rise-in`/`bar-grow` so the first screen never waits for JS). `prefers-reduced-motion` is respected (Motion's `useReducedMotion` + a global CSS rule).
- Deal page: header card (overall, contradicted count, recommendation), stepper with progress bar, sticky underline tabs with counts, memo on a paper card with an "At a glance" side panel, claim cards with verdict borders, score bars + thesis-weight bar, chat bubbles with suggestion chips and typing dots.
- `e2e/tour.spec.ts`: `TOUR_DIR=<dir> pnpm e2e --project desktop -g tour` screenshots every demo page and prints console errors (only the expected 404). Before/after shots in `docs/screenshots/redesign/`.
- The demo fund also lists a "Northstar" (Series B) deal from earlier testing; left as is (data untouched).

### Demo prep — 2026-12-08 (evening)
- **Bugs fixed (offline tests added):** (1) The conflict check flagged values for different periods as contradictions. Front's "120% NRR at 6 months" vs "150% at 1 year" and its quarterly LTV/CAC row (2.5, 2.6, 4.4) were both flagged. `periodTags`/`differentPeriods` (cohort ages, quarters) plus `oneSeries` (both values in one quoted row, or a dated value with others on the same slide) now skip these. Cross-slide conflicts (Loadstar, Brackwell ARR) are still caught. (2) When the guard stripped all of the recommendation reasoning, the memo said "Not enough evidence." It now shows `NO_REASON` (pointing to the cited evidence), and that notice isn't counted as uncited.
- The person's workspace now has the "Ridgeline Ventures" thesis (B2B software, Seed–Series B, US/Europe). Front 2016 was analysed there through the real pipeline (deal 835a49b0…), and its stored extraction was re-checked with the fixed conflict rule. The demo memos were regenerated on Flash-Lite; Loadstar's reasoning is back.
- **Runway check (`runwayGap`, no model call):** when the deck ties a runway claim to the round (same slide, or the round amount in the runway quote), round ÷ monthly burn must cover at least 1/1.2 of it and fall short by under 3 months. Otherwise runway is marked inconsistent with an "implied" mention, and a contradicted consistency claim cites the runway, round and burn slides. Its rationale notes that cash already in the bank could close the gap. Ranges, annual burn and "$K" tables are handled. Brackwell's "$4.0M … 24 months" at $210K/mo → about 19 months: flagged. No stored deal (Loadstar, Tallyroute, Front, NorthStar, real decks) would be flagged.
- `docs/FirstRead-Inside-and-Out.pdf` (28 pages, from `docs/inside-and-out.html`, printed with Playwright Chromium): presenter guide to the whole system with diagrams, a glossary, scoring walk-through on the Front memo, evals and Q&A. Its appendix lists README inconsistencies (test count, "2 are scored", false-supported count).
- **Quota note:** Groq's free tier also has a 200k tokens/day limit (it refills gradually). Tonight's evals plus re-runs used it up, and Flash-Lite 503s are frequent in the evening (US daytime). When both fail, a step errors: retry it.

### Session 3.5 (part 3) — All 13 real decks scored; demo fund restored — 2026-12-08
- `pnpm evals --prepare` ran all 13 real decks (gemini-3.6-flash → Flash-Lite; `GROQ_VISION_MODEL=` so the slow OCR backup stayed off). Alan resumed at analyse, Airbnb at memo (the Groq fallback hit its 8k TPM limit with a 413), and Front C at ingest.
- **Front has 3 decks:** the runner now finds a deal by its deck file (`documents.title = <id>.pdf`), not by company name.
- **Bug: the live-upload e2e deleted the demo fund.** Its cleanup deleted every team the throwaway user belonged to, and that included the shared demo team (new users are viewers of it). Now it deletes only teams the user owns that are not demo teams. The demo fund was reseeded (`pnpm demo:seed`, `--deck deck_tallyroute`; new deal ids), and the 4 real accounts were re-granted viewer access. Loadstar still catches both planted conflicts.
- The citation judge runs in batches of 8 with one retry; a failed judge keeps the deck's previous result instead of aborting the run.
- The runner now writes `evals/summary.json`. The landing page's "Trust, measured" cards read it, and the README block between `<!-- evals:start/end -->` is rewritten too. `pnpm evals --deck __none__` regenerates both without model calls.
- Results: real decks extraction 95% (64 fields), citations 84% (214), claims 71% (45), retrieval 71% (73). Of 15 claim misses, 10 were claims not picked out, 4 too cautious, and 1 false "supported". Demo-deck citations fell to 54% after the reseed (memos written by Flash-Lite/Groq, not 3.5-flash).
- **Quota:** this run used the day's `gemini-3.5-flash` (20) and all 1,000 embeddings. Today's chunks and queries are keyword-only. The bias swaps were skipped to save Flash-Lite for the next morning's demo.
- **Reseeded demo memos are weaker:** they were written on Flash-Lite/Groq, because 3.5/3.6-flash were spent. In both, the recommendation sentence had no citation, so the guard removed it ("Not enough evidence." plus a Citation check notice). Loadstar thesis fit came out at 2/5 (it was 5). A re-run at about 14:50 UTC failed (Groq daily tokens spent, Flash-Lite 503), and its run rows were set back to done (the stored results were untouched). **After 08:00 UTC:** `pnpm demo:seed --from analyse` and `pnpm demo:seed --deck deck_tallyroute --from analyse` on gemini-3.5-flash, then `git checkout tests/fixtures/loadstar-slides.json`.
- **Lesson:** TaskStop on a background `pnpm` shell leaves its node children running. Check `Get-CimInstance Win32_Process -Filter "Name='node.exe'"` and stop only your own PIDs.

### Session 3.5 (part 2) — Score what's ready, demo-proof the quota fallbacks — 2026-12-06
- **Uploads survive a spent embedding quota:** `insertChunks` now stores chunks with a null embedding on a retryable 429, so ingest/research keep working (keyword search finds them). Same idea as the `hybridSearch` fallback; test added. Every embedding call goes through one of those two.
- Misleading error fixed: when every model was in rate-limit cooldown, `lib/llm.ts` said "Every configured Gemini model is over its free daily quota" even for Groq. It now names the provider. User-facing reset time corrected to midnight US Pacific (was "00:00 UTC").
- Scored Intercom and Buffer with `--skip-bias` (bias reruns the scoring agents several times; kept Flash-Lite quota for the person's demo the next morning, before the 13:30 IST reset). Results above and in the README.
- Chunks stored without embeddings today stay keyword-only; re-embedding them later is optional (not needed for the evals' keyword+rerank path).

### Session 3.5 (part 1) — Real-deck eval set — 2026-12-06
- The person saved 13 published decks (Buffer, Airbyte, Front A/B/C, Moz, Alan, Mixpanel, LinkedIn, Intercom, Mattermark; Carta and Airbnb are re-uploads). Front seed, Pitch and both Vesti decks were dropped (no PDF / email-gated); `decks.yaml` updated.
- **All 13 are image-only** (SlideShare exports). The PDF reader handles that (Gemini reads the page images), but labels had to be written by eye: pages extracted with pypdf into contact sheets, every field/claim checked on the image. Labelling rules are in `evals/labels/intercom-preseed.yaml`. Many decks redact numbers (Mixpanel, Front B/C, Airbyte, Alan "€X"), so they test that the app doesn't invent values (`null` labels).
- Airbnb copy is PitchDeckCoach's reproduction (lorem ipsum, adverts, no team/ask slide). Noted in `decks.yaml`.
- `pnpm evals --prepare` runs only the pipeline (no labels needed). Fixed year-only `as_of` (bad `doc_date`) and unchecked document insert. Bias swaps whose names aren't in the deck text are now skipped, not counted as passes (`swapHits`). RESULTS.md now splits real vs synthetic decks and adds a per-deck table.
- **Quota wall:** Flash (both models) was already spent today, so decks ran on Flash-Lite; then the **Gemini embedding quota (1,000 requests/day)** ran out after 2 decks (Intercom, Buffer). Carta stopped at ingest, Airbyte at research; both resume from that stage.
- **Bug found and fixed:** with the embedding quota spent, `hybridSearch` threw, so live chat and analysis failed for the rest of the day. It now falls back to keyword-only search (the SQL already supported a null embedding). Test added.
- Temp helpers `scripts/_dump.ts` (print an eval deal's slides/extraction/claims) and `scripts/_runs.ts` (stage status) are git-ignored.

### Session 3.4 — Docs & launch — 2026-12-06, ~1 h
- Full README (problem, live link, screenshots, pipeline, right-tool table, architecture, free stack, evals + caveats, bias, privacy, setup, deploy, roadmap) and `docs/DEMO.md` (talk track + troubleshooting).
- Added a third demo deck, Tallyroute. The demo now shows *pass* ×2 and *dig deeper*. Added it to the eval set too: all 7 metrics pass over the 2 synthetic decks.
- Fixes found while writing the demo: headline metrics are now claims; chat uses the stored similar deals and renders markdown.
- Checked on the production build: security headers present, cross-site POST → 403, `pnpm e2e` 4 passed, screenshots retaken. History scanned for keys: none.
- Tests: `pnpm test` 168 passed.

### Session 3.3 — Fix + harden — 2026-12-06, ~1 h
- Approved the proposed decks (delegated by the person). None could be downloaded automatically (details in 👤 above), so the eval still covers Loadstar only. It passes all 7 targets, so there were no eval failures to fix.
- Security pass: CSRF origin check, security headers, safe external links. Also confirmed RLS on every table and auth on every route.
- Playwright smoke (desktop + phone) found a real bug: concurrent demo sign-ins failed. Fixed with a password sign-in; the live test now signs in 3 visitors at once. It also found a duplicate h1 (fixed).
- Results: `pnpm e2e` 4 passed (chat check passed with SMOKE_CHAT=1); `pnpm test` 167 passed; live auth 3/3.

### Session 3.2 (part 1) — Eval runner + metrics — 2026-12-06, ~1 h
- Built the eval set format, fetch script, runner and all section 10 metrics. Proposed 14 public decks (`evals/decks.yaml`, status proposed); Loadstar labels come from `_facts.yaml`.
- The first Loadstar run found two real issues:
  - Judge calibration: fixed in the judge prompt.
  - School names lowered the team score: fixed with `redactPedigree` on the agents' inputs.
- Final Loadstar run: all 7 metrics pass (table under Eval results).
- **Next:** after 👤 approval, write labels per deck and run `pnpm evals` a few decks per day. Then 3.3: fix the worst failures, security pass, Playwright smoke, 👤 citation spot-check.
- Tests: `pnpm test` 165 passed (`tests/evals.test.ts`, redaction cases in `tests/analyse.test.ts`).

### Session 3.1 — Audit log, quotas, fallback, error states — 2026-12-06, ~40 min
- Added `/activity`, the `analysis.start`/`analysis.error` audit rows, friendly error messages (pipeline + chat), error and 404 pages, and the retry quota rule.
- Checked with `pnpm dev`: signed out, `/activity` → 307 to login. As the demo account it lists the chat question, memo export, uploads and number edits with deal links. An unknown page returns 404.
- Tests: `pnpm test` 154 passed (`tests/ops.test.ts`: error mapping, audit lines, Gemini 429 → Groq inside a tool loop; runner error now friendly + audited).

### Session 2.5 — Follow-up chat, quotas, isolation — 2026-12-06, ~1 h
- Built the agentic chat (Chat tab), question quotas and the quota banner. Uploads, privacy notice and the deal isolation tests already existed from 1.6 / 2.1.
- Live: "How does this compare with our past deals?" on Loadstar → 3 searches, answer cites the Carbonsure + Verdant Ledger memos and slide 7. "Which numbers don't add up?" (via `pnpm dev`, demo account) → streams the $480k/23 vs $520k/31 ARR conflict with slide citations. Unauthenticated 401, empty question 400, unknown deal 404. Banner shows "questions 1/60".
- Tests: `pnpm test` 139 passed (answer filter, quota messages, tool scoping, tool loop); `tests/live/chat.test.ts` 2/2.

### Session 2.4 — Memo v2 + export — 2026-12-06, ~1 h
- Built memo v2 (scores, thesis fit, past deals, citation repair + uncited filter) and the `.md` export + print view. Re-ran the Loadstar memo: recommendation Pass, citing the red flag, unverified traction and the slide-12 injection; 0 uncited sentences (checked on the downloaded file). The first try showed that dropping uncited sentences can delete the recommendation reason, hence the repair call. Refreshed the two Northstar deals (`pnpm deals:refresh`).
- Tests: `pnpm test` 128 passed (memo v2 tables with remapped ids, 0 uncited; repair call; abbreviation split; export format and file name).

### Session 2.3 — Analysis agents + thesis-weighted scoring — 2026-12-06, ~1 h
- Built the 5 agents, bias rules + filter, score caps, weighted overall, the `analyse` stage and the Scores tab (criteria table for fit, chips per card). Demo deal re-scored with the Northbeam thesis: overall 2.7, fit capped at 2 (red flag: deck numbers don't reconcile).
- Tests: `pnpm test` 124 passed (new `tests/analyse.test.ts`: bias flags/strip, uncited → null, caps, weighted overall, thesis text; agents with mocks: 5 lite calls + 1 bias retry, unknown ids dropped). Live `tests/live/analyse.test.ts` 2/2: same deck, climate-India thesis → fit 5, overall 3.2; US Series A fintech thesis → fit 1, overall 2.1 (traction weight 60%); the team text passes the bias check.

### Session 2.2 — Fund memory — 2026-12-06, ~1 h
- Built the thesis schema, thesis form and paste-to-form (`/fund`), fund memo/IC-note upload and delete, the past-deal search with Groq rerank, the `compare` stage and the Evidence panel. Seeded the demo fund: thesis + 13 docs, 103 chunks.
- Tests: `pnpm test` 118 passed (new `tests/fund.test.ts`: front matter, grouping/ranking, query, weights, thesis parse as untrusted data, rerank + fallback). Live `tests/live/fund.test.ts` 2/2: Loadstar → Haulwise + Carbonsure in the top 2; robots → Tarmac; drayage → Portside; vaccine sensors → ColdChainIQ. A non-member gets nothing (RLS); a team finds its own memo.
- E2E: the demo viewer sees the fund page read-only, the deal page shows 3 similar deals with reasons, `PUT /api/fund/thesis` → 403, and signed-out `/fund` → `/login`.

### Session 2.1b — deck reading timed out on Vercel — 2026-12-06
- 👤's 21-page upload stuck in "Reading the deck": two sequential Flash calls (pages 1–20, then 21) at ~130 s each went past Vercel's 300 s limit. Fix: even batches of ≤12 pages read in parallel, `thinkingLevel: "low"` (20 pages: 129 s → 82 s; whole stage now 42 s), and a 40-page cap with a warning. The deal re-ran locally: all 5 stages in ~100 s. Flash daily quota was used up by then (429 on 3.5 and 3.6), so that run used Flash-Lite.

### Session 2.1 — Auth & teams — 2026-12-06, ~1 h
- Built magic-link sign-in and the "Try the demo" viewer account. Each user gets a personal workspace and read-only demo access, with a header workspace switcher. Access now runs on user sessions + RLS, with per-user and site-wide daily deck limits. The temporary code gate is gone.
- Tests: `pnpm test` 110 passed (new `tests/auth.test.ts`: roles, `pickTeam`, `safeNext`, demo email, quotas). New live `tests/live/auth.test.ts` (3/3): a new user via a real magic-link token gets 1 owned empty team plus a viewer seat on the demo; RLS blocks inserting into the demo; the demo account is viewer-only and its deal insert and storage upload are refused. `rls.test.ts` 9/9 still passes.
- E2E on `pnpm dev` with curl:
  - Signed out: `/deals` → 307 `/login`; API → 401.
  - Demo: sees Loadstar + Northstar, no upload button, `POST /api/deals` → 403, memo page loads.
  - New user: `/auth/callback?token_hash=` → empty "My workspace"; upload create → 200.
  - Bad token → `/login?error=`; `next=//evil.example` → `/deals`. Test user deleted.
- Build and lint clean. Live email sending is untested (needs the 👤 Supabase URL and SMTP steps).

### Session 1.6c — phone check passed — 2026-12-06
- 👤 uploaded the synthetic Northstar Grid diligence pack (21 slides) from a phone: all 5 stages done in ~5 min; memo "Pass"; ARR, growth, NRR, CAC and runway flagged contradicted with slides; market cited from a real report. Fixed: snapshot showed duplicate chips and listed same-value repeats as conflicts. Not caught (no extraction field for them): AI margin 54% vs 29.8%, pipeline 7.8x vs 3.0x — consider in 2.3/3.3.

### Session 1.6b — upload fix after phone test — 2026-12-06
- Phone test: 2 deals created, 0 files in storage (direct browser → supabase.co upload failed), later "Wrong access code" (autofilled old code). Fix: same-origin chunked upload, trimmed codes, `autoComplete="new-password"`, values read from the form at submit, retries, "upload failed" label. Verified in headless Edge (Pixel 7 emulation) against the real DB: 7 MB file → 3 pieces → joined byte-exact → run started; test deals deleted. `pnpm test` 103 passed.

### Session 1.6 — Claim checker + memo v1 + uploads — 2026-12-05, ~1.5 h
- Status: 🟡 built and verified; waiting on 👤 (set `UPLOAD_CODE` on Vercel, phone check)
- Changed: `lib/citations.ts`, `lib/schemas/{claims,memo}.ts`, `lib/prompts/{claims,memo}.ts`, `lib/pipeline/{claims,memo}.ts`, `claims` + `memo` stages, conflict claims in `extract.ts`, groq→gemini fallback in `llm.ts`, `components/{memo-view,upload-form}.tsx`, Memo + Claims tabs, `/deals/new`, `api/deals` + `api/deals/[id]/start`, `lib/supabase/browser.ts`, upload gate in `lib/access.ts`, react-markdown 10.1.0 + remark-gfm 4.0.1.
- Verified: `pnpm test` 99 passed; typecheck, lint, build clean. Demo deal re-run (extract → memo): ARR and customers conflicts **contradicted**, 10 other claims unverifiable with reasons, memo by gemini-3.5-flash with 0 citation warnings, injection line called out as a risk. Local end to end via the real upload API + signed URL: ingest → memo in ~3 min, every stage < 100 s; test deal deleted afterwards.
- Gotchas fixed: null `evidence` on mixed-key insert; Groq echoed claim text as id.
- Next: after the 👤 check, 2.1 auth & teams (replace `lib/access.ts`; uploads then go to the user's own team).

### Session 1.5 — Web research (Tavily + cache + Firecrawl fallback) — 2026-12-05, ~1 h
- Status: ✅
- Changed: `lib/web/{tavily,firecrawl}.ts`, `lib/search.ts` (cached `webSearch`, `readPages`, spend counting), `lib/pipeline/research.ts` (query plan, URL picking, relevance, save + embed), `research` stage in `runner.ts`, Evidence tab on `/deals/[id]`, `limitedEmbed` + `EMBED_TPM` in `lib/limiter.ts`/`lib/llm.ts`, cache key batch 50, Tavily health shows plan usage, `scripts/seed-demo.ts` (`--from`, runs new stages).
- Verified: `pnpm test` 91 passed; typecheck, lint, build clean. Live `tests/live/research.test.ts` 3/3 on Buffer's public seed deck (fields entered by hand, no Gemini quota): **15 relevant pages** (3 founders, 4 market, 4 competitors, 4 company) with URLs and chunks, **11 Tavily credits + 1 Firecrawl** on a cold cache; re-run 0 credits. Demo deal: 8 market/competitor pages.
- Gotchas fixed: embedding 429 (per-text limit), cache URL too long, wrong-person founder pages.
- Next: 1.6 claim checker (Groq, batches of ~8; web pages first; supported needs a non-deck source; cross-slide conflicts → contradicted) + memo v1 (Gemini Flash, every sentence [S#]) + deploy; 👤 open the live link on a phone.

### Session 1.4 — Extraction + Numbers tab + pipeline runner — 2026-12-04, ~1.5 h
- Status: ✅
- Changed: `lib/schemas/deal.ts`, `lib/numbers.ts`, `lib/grounding.ts`, `lib/prompts/extract.ts`, `lib/pipeline/extract.ts`, `lib/pipeline/runner.ts`, `lib/access.ts`, API `/api/deals/[id]/{advance,retry,numbers}`, pages `/deals` and `/deals/[id]` (tabs; Numbers + Claims filled), `components/{progress-steps,numbers-table}.tsx`, shadcn tabs/table/input, `scripts/seed-demo.ts`, `tests/fakedb.ts`, home page link.
- Verified: `pnpm test` 80 passed; live `extract.test.ts` 9/9 (ARR $480k S6, round $750k S12, burn $45k S11, runway 14 S11, GM 78% S8, TAM $14B S5, all quotes verified; ARR + customers conflicts flagged; founded left null; injection not a claim). Misquote and wrong-slide flagging covered offline. Local UI: edit + undo work with the flag; 403 and no edit buttons without it.
- Next: 1.5 web research with Tavily (+cache, Firecrawl fallback): ≥10 relevant pages for one public deck using ≤15 credits.

### Session 1.3 — Deck ingest + demo data — 2026-12-04, ~1.5 h
- Status: ✅
- Changed: `lib/schemas/slides.ts`, `lib/parse/pdf.ts` (Gemini reader, batching, `pdfInfo` text-layer check), `lib/parse/pptx.ts`, `lib/pipeline/ingest.ts` (`ingestDeck`, `ingestTextDocument`, `sectionChunks`), Files API upload in `lib/providers/gemini.ts`, model chain + quota cooldown in `lib/llm.ts`, `data/demo/` (facts, thesis, 8 memos + 4 IC notes, `loadstar-carbon-deck.pdf`), `scripts/build-demo-deck.ts`, `scripts/generate-demo-data.ts`.
- Verified: `pnpm test` 53 passed; `pnpm test:live` 19/19. Live ingest of the synthetic deck: 12 slides in ~30 s, slide 6 chart values exact (120…480), image-only slide 4 read (1,240 tCO2e; 18,400 shipments) and flagged image-heavy, $480k (s6) vs $520k (s11) both captured, injection line transcribed as text.
- Decisions: see "Ingest (1.3)" and "Gemini model chain" above.
- Next: 1.4 extraction (Gemini JSON schema with slide + quote per field, fuzzy quote grounding check) + Numbers tab + pipeline runner (`analysis_runs` state machine). Demo deck's planted numbers are in `_facts.yaml`.

### Session 1.2 — Schema, RLS, hybrid search + rerank — 2026-12-04, ~1.5 h
- Status: ✅
- Changed: `supabase/` (config + 4 migrations: core tables/RLS, `hybrid_search`, `uploads` bucket + policies, grants), `lib/supabase/admin.ts` (service role, `server-only`), `lib/cache.ts` (DB cache, swappable store), `lib/embeddings.ts` (`embedCached` by model/dim/task/sha256), `lib/chunk.ts`, `lib/retrieval.ts` (`hybridSearch`, `rerank`, `searchEvidence`), `lib/indexing.ts` (`insertChunks`), live tests in `tests/live/`.
- Verified: `pnpm test` 39 passed; typecheck + lint clean; `pnpm test:live` 15/15 — 9 RLS checks (cross-team read/write/search/storage blocked, viewer read-only but can chat, audit insert-only, cache closed) and retrieval (growth query → deck slide 4 + web page at 10/10, other deal excluded, `$800k` keyword hit, fund-memory search).
- Gotcha: first push hit "permission denied" → added grants migration. Leftover test users from that run were removed.
- Next: 1.3 deck ingest (Gemini PDF → per-slide JSON, PPTX parser) + demo fund data + synthetic deck PDF. Use `insertChunks` for slide chunks.

### Session 1.1 — Accounts, scaffold, first deploy — 2026-12-03, ~1 h
- Status: ✅ deployed; https://firstread-deal-analyst.vercel.app/api/health 200 with all 5 services OK; `pnpm test:live` 3/3.
- First Vercel deploy was blocked: Next 15.5.4 has CVE-2025-66478. Upgraded to next 15.5.29, react 19.1.10, zod 4.6.7; pnpm overrides postcss 8.5.34 + sharp 0.35.6; `packageManager: pnpm@9.15.9`. `pnpm audit --prod` clean. Vercel project: `firstread-deal-analyst`.
- Fixed during live run: Groq health URL encoded the `/` in the model id; live test now loads `.env.local` with `process.loadEnvFile` (Next skips it when NODE_ENV=test); missing-key errors no longer reported as "network error".
- Changed: Next.js scaffold, shadcn (button/card/badge), Vitest, `CLAUDE.md`, `.env.example`, `lib/env.ts`, `lib/limiter.ts` (token bucket, retry/backoff, Retry-After parsing), `lib/llm.ts` (`generate`, `generateJSON` with Zod validation + one repair, `withTools` ≤4 rounds, `embed`), `lib/providers/{gemini,groq,claude}.ts`, `lib/health.ts`, `/api/health`, landing page, LICENSE, README stub.
- Verified: `pnpm test` 27 passed (3 live skipped); `pnpm typecheck`, `pnpm lint`, `pnpm build` clean. Not yet verified live: no keys yet.
- Next: once keys are in, `pnpm test:live` + deployed `/api/health` → mark 1.1 ✅, then session 1.2 (needs `npx supabase login`).

_(Template:)_

```
### Session 1.x — <name> — <date>, <duration>
- Status: ✅ / 🟡 stopped at …
- Changed: …
- Verified: <commands and results>
- Decisions: …
- Next: …
```
