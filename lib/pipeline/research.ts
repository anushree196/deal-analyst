// Stage 3 — RESEARCH (PLAN.md 7.3). Four topics: founders (professional facts only), market,
// competitors, company. Each topic: 2 basic Tavily searches → the best URLs → one batched Tavily
// extract → saved as `web_page` documents, chunked and embedded. Queries come from the deck
// extraction with templates (no LLM call). Budget: 8 searches + ≤ 4 extract credits per deal.
import type { SupabaseClient } from "@supabase/supabase-js";
import { insertChunks, type NewChunk } from "../indexing";
import { noSpend, readPages, webSearch, type PageText, type SearchHit, type Spend } from "../search";
import type { CheckedExtraction, CheckedField, FieldKey } from "../schemas/deal";
import { effectiveFields } from "./extract";
import { sectionChunks } from "./ingest";

export const TOPICS = ["founders", "market", "competitors", "company"] as const;
export type Topic = (typeof TOPICS)[number];

export interface ResearchInputs {
  company: string;
  oneLiner: string | null;
  sector: string | null;
  geography: string | null;
  founders: string[];
  competitors: string[];
}
export interface PlannedQuery {
  topic: Topic;
  query: string;
  news?: boolean;
}

const PER_TOPIC = 4; // pages kept per topic → ≤ 16 URLs = one extract call (≤ 4 credits)
const MIN_SCORE = 0.3;
const MIN_TEXT = 400;
export const MAX_PAGE_CHARS = 8_000; // ~5 chunks a page keeps a deal near the 100 texts/minute embedding limit
// Social and video sites: logins, no readable text, or personal content we don't want.
const SKIP_HOSTS = ["linkedin.com", "facebook.com", "instagram.com", "x.com", "twitter.com", "tiktok.com", "youtube.com", "pinterest.com", "reddit.com", "quora.com"];

/**
 * Copies of a pitch deck (slide-sharing sites, "pitch deck" teardown pages) repeat the company's
 * own claims, so they are not independent evidence: a claim "confirmed" by its own deck is circular.
 * Pure.
 */
const DECK_HOSTS = ["slideshare.net", "scribd.com", "speakerdeck.com", "docsend.com", "pitch.com", "issuu.com", "yumpu.com", "pitchdeckhunt.com", "bestpitchdeck.com"];
export function isDeckCopy(url: string, title = ""): boolean {
  const h = hostOf(url);
  if (DECK_HOSTS.some((s) => h === s || h.endsWith(`.${s}`))) return true;
  return /pitch[\s_-]?decks?\b|\bseries[\s_-][a-e][\s_-]deck\b|\bseed[\s_-]deck\b|\bslideshow\b/i.test(`${url} ${title}`);
}

const words = (s: string | null | undefined, n: number) =>
  (s ?? "")
    .replace(/[^\p{L}\p{N}&+.\- ]/gu, " ")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, n)
    .join(" ");

export function planQueries(i: ResearchInputs): PlannedQuery[] {
  const co = i.company.trim();
  const what = words(i.oneLiner ?? i.sector, 8);
  const sector = words(i.sector ?? i.oneLiner, 6);
  const where = words(i.geography, 3);
  const q: PlannedQuery[] = [];
  const founders = i.founders.slice(0, 2);
  for (const f of founders) q.push({ topic: "founders", query: `"${f}" ${co} founder background` });
  if (!founders.length) q.push({ topic: "founders", query: `${co} ${what} founders team` });
  if (founders.length < 2) q.push({ topic: "founders", query: `${co} ${sector} CEO co-founder previously` });
  q.push({ topic: "market", query: `${sector} market size growth${where ? ` ${where}` : ""}` });
  q.push({ topic: "market", query: `${what} industry report trends` });
  q.push({ topic: "competitors", query: `${co} competitors alternatives ${sector}` });
  q.push({
    topic: "competitors",
    query: i.competitors.length ? `${i.competitors.slice(0, 3).join(" vs ")} funding` : `${what} startups funding`,
  });
  q.push({ topic: "company", query: `"${co}" ${sector}` });
  q.push({ topic: "company", query: `"${co}" funding OR launch OR customers OR hiring`, news: true });
  return q.map((x) => ({ ...x, query: x.query.replace(/\s+/g, " ").trim() }));
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}
const skipped = (url: string) => {
  const h = hostOf(url);
  return !h || SKIP_HOSTS.some((s) => h === s || h.endsWith(`.${s}`));
};

/**
 * Founder and company pages must name the company. A founder's name alone isn't enough:
 * common names match other people, and facts about the wrong person are worse than none.
 */
export function relevant(topic: Topic, text: string, i: ResearchInputs): boolean {
  if (topic === "market" || topic === "competitors") return true;
  return text.toLowerCase().includes(i.company.toLowerCase());
}

/** Best URLs per topic: by score, deduped across topics (first topic wins), one page per host per topic. */
export function pickUrls(results: Array<{ q: PlannedQuery; hits: SearchHit[] }>, i: ResearchInputs) {
  const chosen = new Map<string, { topic: Topic; hit: SearchHit }>();
  for (const topic of TOPICS) {
    const hits = results
      .filter((r) => r.q.topic === topic)
      .flatMap((r) => r.hits)
      .filter((h) => h.score >= MIN_SCORE && !skipped(h.url) && !isDeckCopy(h.url, h.title) && relevant(topic, `${h.title} ${h.content}`, i))
      .sort((a, b) => b.score - a.score);
    const hosts = new Set<string>();
    for (const h of hits) {
      if (hosts.size >= PER_TOPIC) break;
      if (chosen.has(h.url) || hosts.has(hostOf(h.url))) continue;
      hosts.add(hostOf(h.url));
      chosen.set(h.url, { topic, hit: h });
    }
  }
  return chosen;
}

export async function loadResearchInputs(client: SupabaseClient, dealId: string): Promise<ResearchInputs> {
  const { data: deal, error } = await client.from("deals").select("company_name, sector, geography").eq("id", dealId).single();
  if (error || !deal) throw new Error(error?.message ?? "deal not found");
  const { data: ext } = await client
    .from("extractions")
    .select("json, edited_json, created_at")
    .eq("deal_id", dealId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const json = ext?.json as CheckedExtraction | undefined;
  const edited = (ext?.edited_json ?? null) as Partial<Record<FieldKey, Partial<CheckedField>>> | null;
  const f = json ? effectiveFields(json, edited) : null;
  return {
    company: deal.company_name,
    oneLiner: f?.one_liner?.value_text || null,
    sector: deal.sector ?? (f?.sector?.value_text || null),
    geography: deal.geography ?? (f?.geography?.value_text || null),
    founders: (json?.team ?? []).map((m) => m.name).filter(Boolean),
    competitors: (json?.competitors ?? []).map((c) => c.name).filter(Boolean),
  };
}

export interface ResearchResult {
  queries: number;
  pages: Array<{ topic: Topic; url: string; title: string }>;
  spend: Spend;
}

export async function runResearch(client: SupabaseClient, input: { teamId: string; dealId: string }): Promise<ResearchResult> {
  const inputs = await loadResearchInputs(client, input.dealId);
  const spend = noSpend();
  const planned = planQueries(inputs);
  const results = await Promise.all(
    planned.map(async (q) => ({ q, hits: await webSearch(q.query, { topic: q.news ? "news" : "general", spend }) })),
  );
  const chosen = pickUrls(results, inputs);
  const read = await readPages([...chosen.keys()], spend);

  const keep: Array<{ topic: Topic; page: PageText; hit: SearchHit }> = [];
  for (const page of read) {
    const c = chosen.get(page.url)!;
    if (page.text.trim().length < MIN_TEXT || !relevant(c.topic, page.text, inputs)) continue;
    keep.push({ topic: c.topic, page, hit: c.hit });
  }

  // Replace this deal's earlier web pages (re-runs read from the cache, so they cost nothing).
  await client.from("documents").delete().eq("deal_id", input.dealId).eq("kind", "web_page");
  if (!keep.length) return { queries: planned.length, pages: [], spend };

  const title = (k: (typeof keep)[number]) => (k.page.title || k.hit.title || hostOf(k.page.url)).slice(0, 300);
  const { data: docs, error } = await client
    .from("documents")
    .insert(
      keep.map((k) => ({
        team_id: input.teamId,
        deal_id: input.dealId,
        kind: "web_page",
        title: title(k),
        url: k.page.url,
        doc_date: isoDate(k.hit.published_date),
        status: "processing",
      })),
    )
    .select("id, url");
  if (error) throw new Error(`saving web pages failed: ${error.message}`);
  const idByUrl = new Map((docs as Array<{ id: string; url: string }>).map((d) => [d.url, d.id]));

  const fetchedAt = new Date().toISOString();
  const chunks: NewChunk[] = keep.flatMap((k) =>
    sectionChunks(k.page.text.slice(0, MAX_PAGE_CHARS)).map((c) => ({
      teamId: input.teamId,
      documentId: idByUrl.get(k.page.url)!,
      dealId: input.dealId,
      kind: "web_page" as const,
      section: c.section,
      text: c.text,
      metadata: { title: title(k), url: k.page.url, topic: k.topic, fetched_at: fetchedAt, published: k.hit.published_date ?? null },
      charStart: c.charStart,
      charEnd: c.charEnd,
    })),
  );
  await insertChunks(client, chunks);
  await client.from("documents").update({ status: "ready" }).in("id", [...idByUrl.values()]);

  return { queries: planned.length, pages: keep.map((k) => ({ topic: k.topic, url: k.page.url, title: title(k) })), spend };
}

function isoDate(s: string | null | undefined): string | null {
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}
