// Health checks for each free service. They check the key and reachability without using
// generation quota or search credits where the service allows it.
import { env, requireEnv } from "./env";
import { geminiHealth } from "./providers/gemini";
import { groqHealth } from "./providers/groq";

export interface CheckResult {
  ok: boolean;
  ms: number;
  detail: string;
  optional?: boolean;
}

async function tavilyHealth(): Promise<string> {
  const key = requireEnv("TAVILY_API_KEY");
  const res = await fetch("https://api.tavily.com/usage", { headers: { authorization: `Bearer ${key}` } });
  if (res.ok) {
    const j = (await res.json().catch(() => ({}))) as { account?: { plan_usage?: number; plan_limit?: number | null } };
    const a = j.account;
    // Tavily updates usage with a delay of a few minutes.
    return a ? `key ok, ${a.plan_usage ?? "?"} of ${a.plan_limit ?? "?"} credits used this month` : "key ok";
  }
  throw new Error(`${res.status} ${res.statusText}`);
}

async function firecrawlHealth(): Promise<string> {
  const key = env("FIRECRAWL_API_KEY");
  if (!key) throw new Error("not configured (optional backup)");
  const res = await fetch("https://api.firecrawl.dev/v1/team/credit-usage", { headers: { authorization: `Bearer ${key}` } });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  const j = (await res.json().catch(() => ({}))) as { data?: { remaining_credits?: number } };
  return `key ok${j.data?.remaining_credits !== undefined ? `, ${j.data.remaining_credits} credits left` : ""}`;
}

async function supabaseHealth(): Promise<string> {
  const url = requireEnv("NEXT_PUBLIC_SUPABASE_URL").replace(/\/$/, "");
  const anon = requireEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  const service = requireEnv("SUPABASE_SERVICE_ROLE_KEY");
  const auth = await fetch(`${url}/auth/v1/health`, { headers: { apikey: anon } });
  if (!auth.ok) {
    throw new Error(`auth ${auth.status}${auth.status === 540 || auth.status === 503 ? " (project may be paused — unpause it in the Supabase dashboard)" : ""}`);
  }
  const rest = await fetch(`${url}/rest/v1/`, { headers: { apikey: service, authorization: `Bearer ${service}` } });
  if (!rest.ok) throw new Error(`database API ${rest.status} (check service_role key)`);
  return "auth + database reachable";
}

const CHECKS: Record<string, { run: () => Promise<string>; optional?: boolean }> = {
  gemini: { run: geminiHealth },
  groq: { run: groqHealth },
  tavily: { run: tavilyHealth },
  supabase: { run: supabaseHealth },
  firecrawl: { run: firecrawlHealth, optional: true },
};

function timeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error(`timed out after ${ms} ms`)), ms))]);
}

export async function runHealthChecks(timeoutMs = 8_000) {
  const entries = await Promise.all(
    Object.entries(CHECKS).map(async ([name, c]): Promise<[string, CheckResult]> => {
      const t0 = Date.now();
      try {
        const detail = await timeout(c.run(), timeoutMs);
        return [name, { ok: true, ms: Date.now() - t0, detail, ...(c.optional ? { optional: true } : {}) }];
      } catch (e) {
        return [name, { ok: false, ms: Date.now() - t0, detail: (e as Error).message, ...(c.optional ? { optional: true } : {}) }];
      }
    }),
  );
  const checks = Object.fromEntries(entries);
  const ok = entries.every(([, r]) => r.ok || r.optional);
  return { ok, checks, models: { main: env("GEMINI_MODEL"), lite: env("GEMINI_LITE_MODEL"), groq: env("GROQ_MODEL") } };
}
