// Firecrawl backup (free: 1,000 credits/month, no card). Used when Tavily is out of credits or
// can't read a page. Search = 1 credit per call here (no scraping), scrape = 1 credit per page.
import { env } from "../env";
import { WebError, type PageText, type SearchHit } from "./tavily";

export const firecrawlEnabled = () => Boolean(env("FIRECRAWL_API_KEY"));

async function post<T>(path: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(`https://api.firecrawl.dev/v1/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${env("FIRECRAWL_API_KEY")}` },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = (await res.text().catch(() => "")).slice(0, 300);
    throw new WebError(`firecrawl ${path} ${res.status}: ${text}`, res.status);
  }
  return (await res.json()) as T;
}

export async function firecrawlSearch(query: string, limit = 6): Promise<SearchHit[]> {
  const j = await post<{ data?: Array<{ url: string; title?: string; description?: string }> }>("search", { query, limit });
  // No relevance score from Firecrawl: rank order stands in for it.
  return (j.data ?? []).map((d, i) => ({ url: d.url, title: d.title ?? d.url, content: d.description ?? "", score: 0.9 - i * 0.05 }));
}

export async function firecrawlScrape(url: string): Promise<PageText> {
  const j = await post<{ data?: { markdown?: string; metadata?: { title?: string } } }>("scrape", { url, formats: ["markdown"], onlyMainContent: true, timeout: 30_000 });
  return { url, title: j.data?.metadata?.title ?? null, text: j.data?.markdown ?? "" };
}
