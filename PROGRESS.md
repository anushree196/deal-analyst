# PROGRESS.md — handoff log

> **For Claude Code:** read `CLAUDE.md` and `PLAN.md` first, then this file. Do the first session below that is not ✅. When you stop: update the Status table, add a Session log entry at the top of that section, commit (`1.4: extraction + numbers tab`) and push.
>
> Keep log entries under 15 lines. The next session reads this file instead of your conversation, so record anything it would otherwise have to rediscover.

## 👤 Waiting on the person

_(Write exact asks here when blocked. Clear when done.)_

- **Session 1.1 code is done and committed locally. To finish it, please (all free, no card):**
  1. GitHub: create an empty **private** repo `deal-analyst` (no README/licence), then send Claude Code its URL — it will add the remote and push. (`gh` CLI is not installed; pushing over HTTPS will use Git Credential Manager's browser login.)
  2. Get keys (PLAN.md section 13 steps 2–6): Google AI Studio, Groq, Tavily, Firecrawl, Supabase (URL, anon key, service_role key; enable the `vector` extension). In AI Studio, note which Flash / Flash-Lite models show as free and put their ids in `GEMINI_MODEL` / `GEMINI_LITE_MODEL`.
  3. Copy `.env.example` to `.env.local` in the project folder and paste the values. Leave `DEMO_USER_*` empty for now (created in session 2.1).
  4. After the push: Vercel → Add New → Project → import `deal-analyst` → paste the same env vars → Deploy. Then Supabase → Authentication → URL configuration: Site URL = the Vercel URL, add `https://<project>.vercel.app/**` to redirect URLs.
  5. Tell Claude Code "keys are in" — it will run `pnpm test:live`, check `<vercel-url>/api/health`, and mark 1.1 ✅.

## Status

| Day | Session | Status | Notes |
|---|---|---|---|
| 1 | 1.1 Accounts, scaffold, first deploy | 🟡 | code done; waiting on 👤 keys, repo, Vercel |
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

**Next session:** finish 1.1 (live checks), then 1.2

**Links:** Live URL: _(fill in)_ · GitHub: _(fill in)_ · Supabase project: _(fill in, no keys)_

## Decisions made during the build

_(One line per decision that differs from or adds to PLAN.md, with the reason.)_

- Repo root = this project folder (not a `deal-analyst/` subfolder); package name is `deal-analyst`.
- Next.js 15.5.4 + React 19 + Tailwind 4 + shadcn (new-york, neutral). Zod 4 (built-in `z.toJSONSchema` for structured output).
- Gemini and Groq are called over REST with `fetch` (no SDKs): fewer deps, easy to mock. Providers live in `lib/providers/`; `lib/llm.ts` is the only public entry.
- Gemini structured output uses `responseJsonSchema`; tools use `parametersJsonSchema`. Gemini's own turn is replayed raw so thought signatures survive tool loops.
- Fallback Gemini → Groq happens on 429/5xx after retries, text-only requests only (Groq can't read PDFs). A server asking to wait > 30 s (daily quota) skips retries and falls back immediately.
- `/api/health` uses metadata endpoints (Gemini/Groq model lookup, Tavily `/usage`, Supabase auth health + REST root) so it spends no generation quota or search credits. Firecrawl is optional (doesn't fail health).
- shadcn's registry wired `lib/utils.ts` to an unfamiliar npm package `cn`; replaced with standard `clsx` + `tailwind-merge`.

## Known issues / gotchas

- Supabase free projects pause after 1 week idle — unpause before demos.
- Vercel Hobby functions stop at 300 s — each pipeline stage must stay well under that.
- FREE ONLY: Gemini free tier (limits per project, see AI Studio), Groq free (~1,000 req/day per model), Tavily 1,000 credits/month, Firecrawl 1,000 credits/month.
- Gemini free-tier inputs may be used by Google: demo/public data only; privacy notice on upload.
- Record actual free limits seen in AI Studio/Groq console here once known.
- Local machine: system `node` is v16 (too old for Next 15). Node 20.19.3 is in nvm (`%APPDATA%\nvm\v20.19.3`) and pnpm 9.15.9 is in `~/.local/pnpm`; see CLAUDE.md for the PATH line. `corepack enable` fails (no write access to the nvm folder). Running `nvm use 20.19.3` in an admin terminal would make Node 20 the default.
- `tests/live.test.ts` loads `.env.local` via `@next/env`; run with `pnpm test:live` (Vitest mode `live` sets LIVE=1).

## Eval results

_(Paste the table from `pnpm evals` here in sessions 3.2 and 3.3.)_

## Session log

### Session 1.1 — Accounts, scaffold, first deploy — 2026-12-03, ~1 h
- Status: 🟡 code done; blocked on 👤 accounts/keys/GitHub repo/Vercel (see top).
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
