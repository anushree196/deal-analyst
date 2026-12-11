// Stage 4 — CLAIM CHECKER (PLAN.md 7.5). Each deck claim gets evidence (saved web pages first,
// then other slides) and a verdict: supported / contradicted / unverifiable, with a rationale
// and sources. Groq in batches (Gemini lite if Groq is busy). Rules enforced in code, not trusted
// to the model: supported needs a non-deck source; any verdict but unverifiable needs a source.
// Claims about the public record (past rounds, other companies' valuations, quoted statistics) also
// get one targeted web search each, since the deal's general research rarely covers them.
import type { SupabaseClient } from "@supabase/supabase-js";
import { generateJSON } from "../llm";
import { CLAIMS_SYSTEM, claimsPrompt } from "../prompts/claims";
import { hybridSearch, type Passage } from "../retrieval";
import { webSearch } from "../search";
import type { SearchHit } from "../web/tavily";
import { isDeckCopy } from "./research";
import { VerdictBatchSchema, type EvidenceItem, type Verdict } from "../schemas/claims";
import { CONSISTENCY } from "./extract";

const BATCH = 6;
const WEB_PER_CLAIM = 3;
const DECK_PER_CLAIM = 2;
const PASSAGE_CHARS = 450; // keeps a batch near 4k tokens (Groq free: 8k tokens/minute)
/** Claims per deal that get their own web search (1 Tavily credit each, cached 7 days). */
export const TARGETED_SEARCHES = 4;
const TARGETED_PER_CLAIM = 2;

/**
 * How strongly a claim is about the public record, so a targeted web search can settle it: past
 * funding rounds, other companies' valuations or acquisitions, statistics credited to an outside
 * source. 0 = company-internal (customers, retention), which the web rarely has. Pure.
 */
export function publicFactScore(text: string): number {
  let s = 0;
  if (/\b(raised|raising|funding|funded|seed round|series [a-f]\b|led by|investors?|backed by)\b/i.test(text)) s += 3;
  if (/\b(valued|valuation|acquired|acquisition|bought|ipo|went public|unicorn)\b/i.test(text)) s += 3;
  if (/\b(according to|reports?|reported|survey|study|forrester|gartner|idc|statista|nielsen|comscore|census)\b/i.test(text)) s += 2;
  if (/\b(per day|a day|every day|daily|per month|monthly active)\b/i.test(text) && /\b(billion|million|[0-9]+\s?[mb]\b)/i.test(text)) s += 1;
  return s;
}

function webPassage(h: SearchHit, dealId: string): Passage {
  return { id: `search:${h.url}`, documentId: "", dealId, kind: "web_page", slideNumber: null, section: null, text: h.content, metadata: { title: h.title, url: h.url, published: h.published_date ?? null }, score: 0, ftsRank: null, vecRank: null };
}

const deckCopy = (p: Passage) => isDeckCopy(String(p.metadata.url ?? ""), String(p.metadata.title ?? ""));

/** One web search each for the claims most about the public record (best first, capped). Failures are skipped. */
export async function targetedEvidence(claims: ClaimRow[], dealId: string): Promise<Map<string, Passage[]>> {
  const picked = claims
    .map((c) => ({ c, s: publicFactScore(c.text) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, TARGETED_SEARCHES);
  const out = new Map<string, Passage[]>();
  await Promise.all(
    picked.map(async ({ c }) => {
      try {
        // Extra results because copies of the deck itself (SlideShare etc.) are dropped: they'd be circular.
        const hits = await webSearch(c.text.slice(0, 350), { maxResults: 6 });
        out.set(c.id, hits.filter((h) => h.content.trim().length > 40 && !isDeckCopy(h.url, h.title)).slice(0, TARGETED_PER_CLAIM).map((h) => webPassage(h, dealId)));
      } catch (e) {
        console.warn(`[claims] targeted search failed: ${(e as Error).message.slice(0, 120)}`);
      }
    }),
  );
  return out;
}

export interface ClaimRow {
  id: string;
  text: string;
  slide: number | null;
  quote: string | null;
  category: string | null;
}

export interface CheckedClaim {
  id: string;
  verdict: Verdict;
  rationale: string;
  evidence: EvidenceItem[];
}

function toEvidence(p: Passage): EvidenceItem {
  const m = p.metadata as { title?: string; url?: string; published?: string | null };
  return p.kind === "deck"
    ? { kind: "slide", title: `Slide ${p.slideNumber}${p.section ? `: ${p.section}` : ""}`, slide: p.slideNumber, text: p.text.slice(0, PASSAGE_CHARS) }
    : { kind: p.kind, title: m.title ?? "Web page", url: m.url ?? null, date: m.published ?? dateFromUrl(m.url), text: p.text.slice(0, PASSAGE_CHARS) };
}

/** A date in a news-style URL ("/2010/09/14/…" → "2010-09-14", "/2010/09/" → "2010-09"), so an undated page still shows its age. Pure. */
export function dateFromUrl(url: string | null | undefined): string | null {
  const m = url?.match(/\/((?:19|20)\d{2})\/(0[1-9]|1[0-2])(?:\/(0[1-9]|[12]\d|3[01]))?\//);
  return m ? [m[1], m[2], m[3]].filter(Boolean).join("-") : null;
}

/** Apply the evidence rules to a model verdict. Pure. */
export function enforceRules(verdict: Verdict, rationale: string, cited: EvidenceItem[]): { verdict: Verdict; rationale: string } {
  if (verdict === "supported" && !cited.some((e) => e.kind !== "slide")) {
    return { verdict: "unverifiable", rationale: "Only the deck itself states this; no independent source found." };
  }
  if (verdict !== "unverifiable" && !cited.length) {
    return { verdict: "unverifiable", rationale: "No source was cited for this verdict." };
  }
  return { verdict, rationale };
}

async function evidenceFor(client: SupabaseClient, teamId: string, dealId: string, c: ClaimRow, targeted: Passage[] = []): Promise<Passage[]> {
  const base = { teamId, dealId, query: c.text, includeFundMemory: false };
  const [web, deck] = await Promise.all([
    hybridSearch(client, { ...base, kinds: ["web_page"], matchCount: WEB_PER_CLAIM + 2 }),
    hybridSearch(client, { ...base, kinds: ["deck"], matchCount: DECK_PER_CLAIM + 1 }),
  ]);
  const independent = web.filter((p) => !deckCopy(p));
  // The claim's own slide can't confirm the claim; other slides can contradict it.
  return [...targeted, ...independent.slice(0, targeted.length ? WEB_PER_CLAIM - 1 : WEB_PER_CLAIM), ...deck.filter((p) => p.slideNumber !== c.slide).slice(0, DECK_PER_CLAIM)];
}

export async function checkClaims(
  client: SupabaseClient,
  input: { teamId: string; dealId: string; company: string; claims: ClaimRow[]; asOf?: string | null },
): Promise<{ checked: CheckedClaim[]; calls: number; provider: string | null }> {
  const checked: CheckedClaim[] = [];
  let calls = 0;
  let provider: string | null = null;
  const targeted = await targetedEvidence(input.claims, input.dealId);

  for (let i = 0; i < input.claims.length; i += BATCH) {
    const batch = input.claims.slice(i, i + BATCH);
    const passages = await Promise.all(batch.map((c) => evidenceFor(client, input.teamId, input.dealId, c, targeted.get(c.id))));

    // One numbered source list per batch, deduped across claims.
    const ids = new Map<string, string>(); // passage id → S#
    const sources: Array<{ id: string; label: string; text: string; ev: EvidenceItem }> = [];
    for (const p of passages.flat()) {
      if (ids.has(p.id)) continue;
      const ev = toEvidence(p);
      const id = `S${sources.length + 1}`;
      ids.set(p.id, id);
      sources.push({ id, label: ev.kind === "slide" ? `deck ${ev.title}` : `web: ${ev.title}${ev.url ? ` (${ev.url})` : ""}${ev.date ? `, ${ev.date}` : ""}`, text: ev.text, ev });
    }

    const res = await generateJSON({
      provider: "groq",
      system: CLAIMS_SYSTEM,
      prompt: claimsPrompt(
        input.company,
        sources,
        batch.map((c, j) => ({ id: `C${j + 1}`, text: c.text, slide: c.slide, quote: c.quote })),
        input.asOf ?? null,
      ),
      schema: VerdictBatchSchema,
      schemaName: "verdicts",
      maxTokens: 3000,
    });
    calls++;
    provider = res.provider;

    const byClaim = new Map(res.data.verdicts.map((v) => [v.claim_id.trim().toUpperCase(), v]));
    const sameOrder = res.data.verdicts.length === batch.length;
    batch.forEach((c, j) => {
      // By id; if the model echoed the claim text instead, fall back to order when counts match.
      const v = byClaim.get(`C${j + 1}`) ?? (sameOrder ? res.data.verdicts[j] : undefined);
      const cited = (v?.sources ?? []).flatMap((s) => sources.filter((x) => x.id === s.trim().toUpperCase()).map((x) => x.ev));
      const ruled = v ? enforceRules(v.verdict, v.rationale, cited) : { verdict: "unverifiable" as const, rationale: "The checker returned no verdict for this claim." };
      // Source ids are batch-local; store the evidence itself and strip the ids from the text.
      checked.push({ id: c.id, ...ruled, rationale: ruled.rationale.replace(/\s*\[S\d+(?:\s*,\s*S\d+)*\]/g, "").trim(), evidence: ruled.verdict === "unverifiable" ? [] : cited });
    });
  }
  return { checked, calls, provider };
}

export async function runClaims(client: SupabaseClient, input: { teamId: string; dealId: string }) {
  const { data: deal } = await client.from("deals").select("company_name").eq("id", input.dealId).single();
  const { data: rows, error } = await client.from("claims").select("id, text, slide, quote, category, verdict").eq("deal_id", input.dealId);
  if (error) throw new Error(error.message);
  // Consistency claims, and claims the deck itself contradicts, were decided in code at extraction.
  const claims = ((rows ?? []) as Array<ClaimRow & { verdict: string | null }>).filter((c) => c.category !== CONSISTENCY && !c.verdict);
  if (!claims.length) return { checked: [] as CheckedClaim[], calls: 0, provider: null };

  // The deck's date, so a figure the web reports for a later time isn't read as a contradiction.
  const { data: deck } = await client.from("documents").select("doc_date").eq("deal_id", input.dealId).eq("kind", "deck").order("created_at").limit(1).maybeSingle();
  const r = await checkClaims(client, { ...input, company: deal?.company_name ?? "", claims, asOf: (deck?.doc_date as string | null | undefined) ?? null });
  for (const c of r.checked) {
    const { error: e } = await client.from("claims").update({ verdict: c.verdict, rationale: c.rationale, evidence: c.evidence }).eq("id", c.id);
    if (e) throw new Error(`saving verdict failed: ${e.message}`);
  }
  return r;
}
