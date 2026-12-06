// Daily deck-analysis limits (PLAN.md 2.1): per user and across the whole site, so the free
// Gemini Flash quota (~20 requests/day; each deck uses ~2) is never exhausted by one person.
// Counts live in `usage` / `usage_global` (service role only). Read-then-write is not atomic;
// at this scale an occasional extra deck is acceptable.
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AccessError } from "./access";

export interface DeckLimits {
  perUser: number;
  global: number;
}

export function deckLimits(): DeckLimits {
  const n = (v: string | undefined, d: number) => (v && Number.isFinite(Number(v)) ? Number(v) : d);
  return { perUser: n(process.env.USER_DAILY_DECKS, 2), global: n(process.env.GLOBAL_DAILY_DECKS, 10) };
}

/** UTC day, matching how the counters are keyed. */
export const today = (now = new Date()) => now.toISOString().slice(0, 10);

/** Null when another deck is allowed, else the message to show. Pure. */
export function deckQuotaError(used: { user: number; global: number }, limits: DeckLimits): string | null {
  if (used.global >= limits.global) return "Free daily limit reached for the whole site. Try again tomorrow.";
  if (used.user >= limits.perUser) return `You've analysed ${limits.perUser} decks today (the free daily limit). Try again tomorrow.`;
  return null;
}

async function usedToday(admin: SupabaseClient, userId: string, day: string) {
  const [u, g] = await Promise.all([
    admin.from("usage").select("deals_run").eq("user_id", userId).eq("day", day).maybeSingle(),
    admin.from("usage_global").select("deals_run").eq("day", day).maybeSingle(),
  ]);
  if (u.error) throw new Error(u.error.message);
  if (g.error) throw new Error(g.error.message);
  return { user: (u.data?.deals_run as number | undefined) ?? 0, global: (g.data?.deals_run as number | undefined) ?? 0 };
}

export async function requireDeckQuota(admin: SupabaseClient, userId: string): Promise<void> {
  const msg = deckQuotaError(await usedToday(admin, userId, today()), deckLimits());
  if (msg) throw new AccessError(msg, 429);
}

/** Counts one started analysis against the user and the site. */
export async function recordDeckRun(admin: SupabaseClient, userId: string): Promise<void> {
  const day = today();
  const used = await usedToday(admin, userId, day);
  const [u, g] = await Promise.all([
    admin.from("usage").upsert({ user_id: userId, day, deals_run: used.user + 1 }, { onConflict: "user_id,day" }),
    admin.from("usage_global").upsert({ day, deals_run: used.global + 1 }, { onConflict: "day" }),
  ]);
  if (u.error) throw new Error(u.error.message);
  if (g.error) throw new Error(g.error.message);
}

// ---------------------------------------------------------------- chat questions
// Flash-Lite has ~500 free requests/day and a question takes 1-4, so: per user per day, a larger
// shared allowance for the one demo account all visitors use, and a site-wide cap.

export interface QuestionLimits {
  perUser: number;
  demo: number;
  global: number;
}

export function questionLimits(): QuestionLimits {
  const n = (v: string | undefined, d: number) => (v && Number.isFinite(Number(v)) ? Number(v) : d);
  return { perUser: n(process.env.USER_DAILY_QUESTIONS, 20), demo: n(process.env.DEMO_DAILY_QUESTIONS, 60), global: n(process.env.GLOBAL_DAILY_QUESTIONS, 150) };
}

/** Null when another question is allowed, else the message to show. Pure. */
export function questionQuotaError(used: { user: number; global: number }, limits: QuestionLimits, demo: boolean): string | null {
  if (used.global >= limits.global) return "Free daily question limit reached for the whole site. Try again tomorrow.";
  const mine = demo ? limits.demo : limits.perUser;
  if (used.user >= mine) return demo ? "The demo's shared daily question limit is used up. Sign in with your email to ask more." : `You've asked ${mine} questions today (the free daily limit). Try again tomorrow.`;
  return null;
}

async function questionsToday(admin: SupabaseClient, userId: string, day: string) {
  const { data, error } = await admin.from("usage").select("user_id, questions").eq("day", day);
  if (error) throw new Error(error.message);
  const rows = data ?? [];
  return { user: rows.find((r) => r.user_id === userId)?.questions ?? 0, global: rows.reduce((a, r) => a + (r.questions ?? 0), 0) };
}

export async function requireQuestionQuota(admin: SupabaseClient, userId: string, demo: boolean): Promise<void> {
  const msg = questionQuotaError(await questionsToday(admin, userId, today()), questionLimits(), demo);
  if (msg) throw new AccessError(msg, 429);
}

export async function recordQuestion(admin: SupabaseClient, userId: string): Promise<void> {
  const day = today();
  const { data } = await admin.from("usage").select("questions").eq("user_id", userId).eq("day", day).maybeSingle();
  const { error } = await admin.from("usage").upsert({ user_id: userId, day, questions: (data?.questions ?? 0) + 1 }, { onConflict: "user_id,day" });
  if (error) throw new Error(error.message);
}

/** Today's usage and limits for the banner. */
export async function usageSummary(admin: SupabaseClient, userId: string, demo: boolean) {
  const day = today();
  const [{ data: rows }, { data: g }] = await Promise.all([
    admin.from("usage").select("user_id, deals_run, questions").eq("day", day),
    admin.from("usage_global").select("deals_run").eq("day", day).maybeSingle(),
  ]);
  const mine = (rows ?? []).find((r) => r.user_id === userId);
  const decks = deckLimits();
  const qs = questionLimits();
  const globalQuestions = (rows ?? []).reduce((a, r) => a + (r.questions ?? 0), 0);
  return {
    decks: { used: mine?.deals_run ?? 0, limit: decks.perUser, siteUsed: g?.deals_run ?? 0, siteLimit: decks.global },
    questions: { used: mine?.questions ?? 0, limit: demo ? qs.demo : qs.perUser, siteUsed: globalQuestions, siteLimit: qs.global },
  };
}
