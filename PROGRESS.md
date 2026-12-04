# PROGRESS.md — handoff log

> **For Claude Code:** read `CLAUDE.md` and `PLAN.md` first, then this file. Do the first session below that is not ✅. When you stop: update the Status table, add a Session log entry at the top of that section, commit (`1.4: extraction + numbers tab`) and push.
>
> Keep log entries under 15 lines. The next session reads this file instead of your conversation, so record anything it would otherwise have to rediscover.

## 👤 Waiting on the person

_(Write exact asks here when blocked. Clear when done.)_

- Check: Supabase → Authentication → URL configuration: Site URL = `https://firstread-deal-analyst.vercel.app`, redirect URLs include `https://firstread-deal-analyst.vercel.app/**` and `http://localhost:3000/**` (needed for magic links in 2.1).
- **Vercel env vars (2 min):** Vercel → firstread-deal-analyst → Settings → Environment Variables: set `GEMINI_MODEL` = `gemini-3.5-flash` and `GEMINI_FALLBACK_MODEL` = `gemini-3.6-flash,gemini-3.5-flash-lite`, then Deployments → Redeploy. (The preview model allows only 20 free requests/day.)
- **AI Studio check (optional, 2 min):** aistudio.google.com → Usage / Rate limits: note the requests-per-day for `gemini-3.5-flash`, `gemini-3.6-flash`, `gemini-3.5-flash-lite` and tell Claude Code, so it can be recorded below.
- Supabase CLI is logged in and linked; migrations need your OK each time — the CLI asks before changing the hosted DB.

## Status

| Day | Session | Status | Notes |
|---|---|---|---|
| 1 | 1.1 Accounts, scaffold, first deploy | ✅ | live: /api/health all OK |
| 1 | 1.2 Schema, RLS, hybrid search + rerank | ✅ | 4 migrations live; 15/15 live tests |
| 1 | 1.3 Deck ingest + demo data | ✅ | synthetic deck → 12 slides, exact chart values, image slide read |
| 1 | 1.4 Structured extraction + Numbers tab | ⬜ | |
| 1 | 1.5 Web research agents | ⬜ | |
| 1 | 1.6 Claim checker + memo v1 + live deploy | ⬜ | |
| 2 | 2.1 Auth & teams | ⬜ | |
| 2 | 2.2 Fund memory (thesis + past memos) | ⬜ | |
| 2 | 2.3 Analysis agents + scoring (bias rules) | ⬜ | |
| 2 | 2.4 Memo v2 + export | ⬜ | |
| 2 | 2.5 Uploads, isolation, follow-up chat | ⬜ | |
| 3 | 3.1 Audit log, quotas, fallback, errors | ⬜ | |
| 3 | 3.2 Eval set + runner | ⬜ | needs 👤 approve startup list |
| 3 | 3.3 Fix + harden | ⬜ | needs 👤 spot-check citations |
| 3 | 3.4 Docs & launch | ⬜ | needs 👤 make repo public |
| 3 | 3.5 Buffer | ⬜ | |

Legend: ⬜ not started · 🟡 in progress · ✅ done · ⛔ blocked

**Next session:** 1.4

**Links:** Live URL: https://firstread-deal-analyst.vercel.app (the `*-projects.vercel.app` URLs are behind Vercel login) · GitHub: https://github.com/anushree196/deal-analyst (private) · Supabase project ref: `zvauospzeovvmthhqvho` (ap-southeast-2, Postgres 17, pgvector 0.8.2 in `extensions` schema)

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
- Demo data: `data/demo/_facts.yaml` is the source of truth (fund, 12 past deals, deck incl. planted traps). `pnpm demo:data` (Gemini, skips existing files unless `--force`) and `pnpm demo:deck` (pdf-lib + sharp, deterministic). All files carry a SYNTHETIC banner.
- Audit log is insert-only via a trigger (also blocks service role); only a cascade from deleting the team/user may remove rows (`pg_trigger_depth() > 1`).
- `GEMINI_FALLBACK_MODEL` (optional): second Gemini model tried on 429/5xx before Groq, so PDF steps survive an overloaded main model. Order: main → fallback Gemini → Groq (text only).
- Gemini health check now does a real tiny generation on main + lite models (metadata lookup gave false OKs), cached 10 min per instance so public `/api/health` can't drain quota.
- shadcn's registry wired `lib/utils.ts` to an unfamiliar npm package `cn`; replaced with standard `clsx` + `tailwind-merge`.

## Known issues / gotchas

- Supabase free projects pause after 1 week idle — unpause before demos.
- Vercel Hobby functions stop at 300 s — each pipeline stage must stay well under that.
- FREE ONLY: Gemini free tier (limits per project, see AI Studio), Groq free (~1,000 req/day per model), Tavily 1,000 credits/month, Firecrawl 1,000 credits/month.
- Gemini free-tier inputs may be used by Google: demo/public data only; privacy notice on upload.
- Record actual free limits seen in AI Studio/Groq console here once known.
- **Gemini free quota (2026-12-04):** `gemini-3-flash-preview` = **20 requests/day** (`GenerateRequestsPerDayPerProjectPerModel-FreeTier`); hit it during 1.3. Switched main to `gemini-3.5-flash` (stable). Quotas are per model per project, so the fallback chain spreads load. Avoid spending main-model calls in health checks or repeated live runs; run single live files while fixing.
- **Gemini models (2026-12-03, this key):** `gemini-2.5-flash` / `-lite` → 404 "no longer available to new users" (model lookup still lists them!). `gemini-3.5/3.6/3.7/3.8-flash` → repeated 503 "high demand". Working: `gemini-3-flash-preview` (main), `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`, `gemini-flash-lite-latest`. Retry 3.8-flash later and switch `GEMINI_MODEL` if it's stable. Embeddings `gemini-embedding-001` @768 OK.
- Local machine: system `node` is v16 (too old for Next 15). Node 20.19.3 is in nvm (`%APPDATA%\nvm\v20.19.3`) and pnpm 9.15.9 is in `~/.local/pnpm`; see CLAUDE.md for the PATH line. `corepack enable` fails (no write access to the nvm folder). Running `nvm use 20.19.3` in an admin terminal would make Node 20 the default.
- Live tests live in `tests/live/` (shared helpers in `tests/live/setup.ts`, which loads `.env.local`); `pnpm test:live` runs them one file at a time. `pnpm test` excludes them.
- **New Supabase projects don't auto-grant tables created by migrations to anon/authenticated/service_role** ("permission denied for table …", even with the service key). Every new table needs explicit grants — see `20261204000004_grants.sql` (default privileges now cover service_role + sequences; still grant `authenticated` per table).
- Supabase CLI: use `npx -y supabase@3.5.0 …` (not a dependency, keeps Vercel installs lean). Remote commands need `--remote`; `db push --remote` needs the person's OK (`--yes` only after they approve). `db query --remote --read-only "<sql>"` is handy for inspection.

## Eval results

_(Paste the table from `pnpm evals` here in sessions 3.2 and 3.3.)_

## Session log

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
