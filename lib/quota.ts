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
