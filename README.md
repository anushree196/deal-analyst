# Deal Analyst

An AI analyst that does a VC associate's first-pass work on a startup, personalised to the fund looking at it: reads the pitch deck, checks claims against the live web, scores against the fund's thesis and past deals, and writes a cited pursue / dig deeper / pass memo for human review.

Runs entirely on free tiers (Gemini, Groq, Tavily, Supabase, Vercel). Work in progress — see [PLAN.md](PLAN.md) and [PROGRESS.md](PROGRESS.md). Full README comes in session 3.4.

## Local setup

1. Node 20+ and pnpm 9.
2. `pnpm install`
3. Copy `.env.example` to `.env.local` and fill in the keys (PLAN.md section 13).
4. `pnpm dev`, then open http://localhost:3000/api/health — every service should show `ok: true`.
5. `pnpm test` (offline), `pnpm test:live` (real services).
