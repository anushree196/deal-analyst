// Web search + page reading with a 7-day cache (keyed by query and by URL). Tavily first;
// Firecrawl when Tavily fails (credits out, outage) or can't read a page.
import { createHash } from "node:crypto";
import { cacheGetMany, cacheSetMany, DAY_MS } from "./cache";
import { firecrawlEnabled, firecrawlScrape, firecrawlSearch } from "./web/firecrawl";
import { tavilyExtract, tavilySearch, type PageText, type SearchHit } from "./web/tavily";

export type { PageText, SearchHit };
export const WEB_CACHE_MS = 7 * DAY_MS;
const FIRECRAWL_SCRAPE_MAX = 3; // pages per call to read with Firecrawl when Tavily can't

/** Credits spent by non-cached calls, per service. */
export interface Spend {
  tavily: number;
  firecrawl: number;
}
export const noSpend = (): Spend => ({ tavily: 0, firecrawl: 0 });

const sha = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 32);
export const searchKey = (query: string, topic: string, max: number) => `search:${topic}:${max}:${sha(query.trim().toLowerCase())}`;
export const pageKey = (url: string) => `page:${sha(url.trim())}`;

export async function webSearch(query: string, opts: { topic?: "general" | "news"; maxResults?: number; spend?: Spend } = {}): Promise<SearchHit[]> {
  const topic = opts.topic ?? "general";
  const max = opts.maxResults ?? 6;
  const key = searchKey(query, topic, max);
  const hit = (await cacheGetMany<SearchHit[]>([key], WEB_CACHE_MS)).get(key);
  if (hit) return hit;
  let hits: SearchHit[];
  try {
    const r = await tavilySearch(query, { topic, maxResults: max });
    hits = r.hits;
    if (opts.spend) opts.spend.tavily += r.credits;
  } catch (e) {
    if (!firecrawlEnabled()) throw e;
    hits = await firecrawlSearch(query, max);
    if (opts.spend) opts.spend.firecrawl += 1;
  }
  await cacheSetMany([{ key, body: hits }]);
  return hits;
}

/** Read pages (cached per URL). Pages that can't be read are left out. */
export async function readPages(urls: string[], spend: Spend = noSpend()): Promise<PageText[]> {
  const unique = [...new Set(urls)];
  const cached = await cacheGetMany<PageText>(unique.map(pageKey), WEB_CACHE_MS);
  const got = new Map<string, PageText>();
  for (const u of unique) {
    const c = cached.get(pageKey(u));
    if (c) got.set(u, c);
  }
  let missing = unique.filter((u) => !got.has(u));
  const fresh: Array<[string, PageText]> = []; // [URL we asked for, page]

  for (let i = 0; i < missing.length; i += 20) {
    const batch = missing.slice(i, i + 20);
    try {
      const r = await tavilyExtract(batch);
      spend.tavily += r.credits;
      for (const p of r.pages) {
        if (!p.text.trim()) continue;
        const asked = batchUrl(p.url, batch);
        fresh.push([asked, { ...p, url: asked }]);
        got.set(asked, { ...p, url: asked });
      }
    } catch (e) {
      if (!firecrawlEnabled()) throw e;
    }
  }
  missing = missing.filter((u) => !got.has(u));

  if (firecrawlEnabled()) {
    for (const u of missing.slice(0, FIRECRAWL_SCRAPE_MAX)) {
      try {
        const p = await firecrawlScrape(u);
        spend.firecrawl += 1;
        if (p.text.trim()) {
          fresh.push([u, p]);
          got.set(u, p);
        }
      } catch {
        // blocked or unreadable: skip the page
      }
    }
  }

  await cacheSetMany(fresh.map(([u, p]) => ({ key: pageKey(u), body: p })));
  return unique.flatMap((u) => (got.has(u) ? [got.get(u)!] : []));
}

/** Tavily may echo a URL slightly differently (trailing slash); map it back to the one we asked for. */
function batchUrl(url: string, asked: string[]): string {
  const strip = (u: string) => u.replace(/\/+$/, "");
  return asked.find((a) => a === url) ?? asked.find((a) => strip(a) === strip(url)) ?? url;
}
