import { vi } from "vitest";
import { clock, resetLimiter } from "@/lib/limiter";
import { resetGeminiHealthCache } from "@/lib/providers/gemini";
import { resetCooldowns } from "@/lib/llm";

export const TEST_ENV = {
  GEMINI_API_KEY: "g-key",
  GEMINI_MODEL: "gemini-test-flash",
  GEMINI_LITE_MODEL: "gemini-test-lite",
  GEMINI_FALLBACK_MODEL: "",
  GEMINI_EMBED_MODEL: "gemini-embedding-test",
  EMBED_DIM: "4",
  GROQ_API_KEY: "q-key",
  GROQ_MODEL: "openai/gpt-oss-120b",
  TAVILY_API_KEY: "t-key",
  FIRECRAWL_API_KEY: "",
  NEXT_PUBLIC_SUPABASE_URL: "https://proj.supabase.co",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon",
  SUPABASE_SERVICE_ROLE_KEY: "service",
  GEMINI_RPM: "1000",
  GROQ_RPM: "1000",
  EMBED_TPM: "1000",
};

export function setupEnv() {
  for (const [k, v] of Object.entries(TEST_ENV)) vi.stubEnv(k, v);
  resetLimiter();
  resetGeminiHealthCache();
  resetCooldowns();
  const sleeps: number[] = [];
  clock.sleep = async (ms: number) => {
    sleeps.push(ms);
  };
  return { sleeps };
}

export function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
}

export const geminiText = (text: string) => ({
  candidates: [{ content: { role: "model", parts: [{ text }] }, finishReason: "STOP" }],
});

export const groqText = (text: string) => ({ choices: [{ message: { role: "assistant", content: text } }] });

/** Route mocked fetch calls by URL substring. Each handler gets (url, init). */
export function mockFetch(routes: Array<[string, (url: string, init?: RequestInit) => Response | Promise<Response>]>) {
  const calls: Array<{ url: string; body?: unknown }> = [];
  const fn = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const route = routes.find(([frag]) => url.includes(frag));
    if (!route) throw new Error(`Unmocked fetch: ${url}`);
    return route[1](url, init);
  });
  vi.stubGlobal("fetch", fn);
  return { fn, calls };
}
