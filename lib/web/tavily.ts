// Tavily REST client (free Researcher plan: basic search = 1 credit; extract = 1 credit per
// 5 successful pages). Returns the credits each call used so the stage can report its spend.
import { requireEnv } from "../env";

/** A failed web call; `status` lets the caller decide whether to try the fallback. */
export class WebError extends Error {
  constructor(message: string, public status: number) {
    super(message);
    this.name = "WebError";
  }
}

export interface SearchHit {
  url: string;
  title: string;
  content: string; // short snippet
  score: number;
  published_date?: string | null;
}
export interface PageText {
  url: string;
  title: string | null;
  text: string;
}

async function post<T>(path: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(`https://api.tavily.com/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${requireEnv("TAVILY_API_KEY")}` },
    body: JSON.stringify({ ...body, include_usage: true }),
  });
  if (!res.ok) {
    const text = (await res.text().catch(() => "")).slice(0, 300);
    // 432/433 = plan or pay-as-you-go limit reached; the caller switches to Firecrawl.
    throw new WebError(`tavily ${path} ${res.status}: ${text}`, res.status);
  }
  return (await res.json()) as T;
}

export async function tavilySearch(query: string, opts: { maxResults?: number; topic?: "general" | "news" } = {}) {
  const j = await post<{ results?: SearchHit[]; usage?: { credits?: number } }>("search", {
    query,
    search_depth: "basic",
    topic: opts.topic ?? "general",
    max_results: opts.maxResults ?? 6,
  });
  return { hits: j.results ?? [], credits: j.usage?.credits ?? 1 };
}

/** Up to 20 URLs per call. */
export async function tavilyExtract(urls: string[]) {
  const j = await post<{ results?: Array<{ url: string; raw_content?: string; title?: string }>; failed_results?: Array<{ url: string; error?: string }>; usage?: { credits?: number } }>(
    "extract",
    { urls, extract_depth: "basic", format: "markdown" },
  );
  const pages: PageText[] = (j.results ?? []).map((r) => ({ url: r.url, title: r.title ?? null, text: r.raw_content ?? "" }));
  const ok = pages.filter((p) => p.text).length;
  return { pages, failed: (j.failed_results ?? []).map((f) => f.url), credits: j.usage?.credits ?? Math.ceil(ok / 5) };
}
