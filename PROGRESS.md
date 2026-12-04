# PROGRESS.md — handoff log

> **For Claude Code:** read `CLAUDE.md` and `PLAN.md` first, then this file. Do the first session below that is not ✅. When you stop: update the Status table, add a Session log entry at the top of that section, commit (`1.4: extraction + numbers tab`) and push.
>
> Keep log entries under 15 lines. The next session reads this file instead of your conversation, so record anything it would otherwise have to rediscover.

## 👤 Waiting on the person

_(Write exact asks here when blocked. Clear when done.)_

- Check: Supabase → Authentication → URL configuration: Site URL = `https://firstread-deal-analyst.vercel.app`, redirect URLs include `https://firstread-deal-analyst.vercel.app/**` and `http://localhost:3000/**` (needed for magic links in 2.1).
- Session 1.2 will ask you to run `npx supabase login` once.

## Status

| Day | Session | Status | Notes |
|---|---|---|---|
| 1 | 1.1 Accounts, scaffold, first deploy | ✅ | live: /api/health all OK |
| 1 | 1.2 Schema, RLS, hybrid search + rerank | ⬜ | needs 👤 CLI login |
| 1 | 1.3 Deck ingest + demo data | ⬜ | |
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

**Next session:** 1.2

**Links:** Live URL: https://firstread-deal-analyst.vercel.app (the `*-projects.vercel.app` URLs are behind Vercel login) · GitHub: https://github.com/anushree196/deal-analyst (private) · Supabase project: _(fill in, no keys)_

## Decisions made during the build

_(One line per decision that differs from or adds to PLAN.md, with the reason.)_

- Repo root = this project folder (not a `deal-analyst/` subfolder); package name is `deal-analyst`.
- Next.js 15.5.4 + React 19 + Tailwind 4 + shadcn (new-york, neutral). Zod 4 (built-in `z.toJSONSchema` for structured output).
- Gemini and Groq are called over REST with `fetch` (no SDKs): fewer deps, easy to mock. Providers live in `lib/providers/`; `lib/llm.ts` is the only public entry.
- Gemini structured output uses `responseJsonSchema`; tools use `parametersJsonSchema`. Gemini's own turn is replayed raw so thought signatures survive tool loops.
- Fallback Gemini → Groq happens on 429/5xx after retries, text-only requests only (Groq can't read PDFs). A server asking to wait > 30 s (daily quota) skips retries and falls back immediately.
- `/api/health` uses metadata endpoints (Gemini/Groq model lookup, Tavily `/usage`, Supabase auth health + REST root) so it spends no generation quota or search credits. Firecrawl is optional (doesn't fail health).
- `GEMINI_FALLBACK_MODEL` (optional): second Gemini model tried on 429/5xx before Groq, so PDF steps survive an overloaded main model. Order: main → fallback Gemini → Groq (text only).
- Gemini health check now does a real tiny generation on main + lite models (metadata lookup gave false OKs), cached 10 min per instance so public `/api/health` can't drain quota.
- shadcn's registry wired `lib/utils.ts` to an unfamiliar npm package `cn`; replaced with standard `clsx` + `tailwind-merge`.

## Known issues / gotchas

- Supabase free projects pause after 1 week idle — unpause before demos.
- Vercel Hobby functions stop at 300 s — each pipeline stage must stay well under that.
- FREE ONLY: Gemini free tier (limits per project, see AI Studio), Groq free (~1,000 req/day per model), Tavily 1,000 credits/month, Firecrawl 1,000 credits/month.
- Gemini free-tier inputs may be used by Google: demo/public data only; privacy notice on upload.
- Record actual free limits seen in AI Studio/Groq console here once known.
- **Gemini models (2026-12-03, this key):** `gemini-2.5-flash` / `-lite` → 404 "no longer available to new users" (model lookup still lists them!). `gemini-3.5/3.6/3.7/3.8-flash` → repeated 503 "high demand". Working: `gemini-3-flash-preview` (main), `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`, `gemini-flash-lite-latest`. Retry 3.8-flash later and switch `GEMINI_MODEL` if it's stable. Embeddings `gemini-embedding-001` @768 OK.
- Local machine: system `node` is v16 (too old for Next 15). Node 20.19.3 is in nvm (`%APPDATA%\nvm\v20.19.3`) and pnpm 9.15.9 is in `~/.local/pnpm`; see CLAUDE.md for the PATH line. `corepack enable` fails (no write access to the nvm folder). Running `nvm use 20.19.3` in an admin terminal would make Node 20 the default.
- `tests/live.test.ts` loads `.env.local` via `@next/env`; run with `pnpm test:live` (Vitest mode `live` sets LIVE=1).

## Eval results

_(Paste the table from `pnpm evals` here in sessions 3.2 and 3.3.)_

## Session log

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
