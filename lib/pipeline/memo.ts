// Stage 5 — MEMO v1 (PLAN.md 7.6). The model (Gemini Flash) writes only cited prose; the numbers
// snapshot, the claims-vs-evidence table and the source list are built here from structured data,
// so every number in the memo comes from extraction with its slide and quote.
import type { SupabaseClient } from "@supabase/supabase-js";
import { createHash } from "node:crypto";
import { dropUnknownCitations, SourceRegistry, splitCitations, validateCitations, type Source } from "../citations";
import { generateJSON } from "../llm";
import { differs, parseNumber } from "../numbers";
import { MEMO_SYSTEM, memoPrompt, TEAM_DISCLAIMER } from "../prompts/memo";
import { hybridSearch } from "../retrieval";
import type { EvidenceItem } from "../schemas/claims";
import { FIELD_KEYS, FIELD_LABELS, type CheckedExtraction, type CheckedField, type FieldKey } from "../schemas/deal";
import { MemoDraftSchema, RECOMMENDATION_LABELS, type MemoDraft, type MemoSources } from "../schemas/memo";
import { slideSearchText, type Slide } from "../schemas/slides";
import { effectiveFields, loadDeckSlides } from "./extract";

const SLIDE_CHARS = 700;
const WEB_CHARS = 600;
const SNAPSHOT_SKIP: FieldKey[] = ["company_name", "one_liner"];

export interface ClaimForMemo {
  text: string;
  slide: number | null;
  quote: string | null;
  verdict: string | null;
  rationale: string | null;
  evidence: EvidenceItem[];
}

export interface MemoInputs {
  company: string;
  asOf: string;
  slides: Slide[];
  fields: Record<FieldKey, CheckedField | null>;
  edited: Set<string>;
  claims: ClaimForMemo[];
  web: Array<{ key: string; title: string; url: string | null; date: string | null; text: string }>;
}

const cell = (s: string) => s.replace(/\|/g, "\\|").replace(/\s*\n\s*/g, " ").trim();
const hash = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 16);

/** Registers every source the memo may cite; slides first so slide N tends to be a low S#. */
export function buildRegistry(i: MemoInputs) {
  const reg = new SourceRegistry();
  const slideId = new Map<number, string>();
  for (const s of i.slides) {
    slideId.set(s.number, reg.add(`slide:${s.number}`, { kind: "slide", title: `Slide ${s.number}${s.title ? `: ${s.title}` : ""}`, slide: s.number, text: slideSearchText(s).slice(0, SLIDE_CHARS) }));
  }
  const webIds = i.web.map((w) => reg.add(`web:${w.key}`, { kind: "web_page", title: w.title, url: w.url, date: w.date, text: w.text.slice(0, WEB_CHARS) }));
  const evidenceId = (e: EvidenceItem) =>
    e.kind === "slide" && e.slide != null && slideId.has(e.slide)
      ? slideId.get(e.slide)!
      : reg.add(`ev:${e.url ?? e.title}:${hash(e.text)}`, { kind: e.kind === "slide" ? "slide" : "web_page", title: e.title, slide: e.slide ?? null, url: e.url ?? null, date: e.date ?? null, text: e.text });
  const claimIds = i.claims.map((c) => ({
    own: c.slide != null ? slideId.get(c.slide) ?? null : null,
    evidence: [...new Set(c.evidence.map(evidenceId))],
  }));
  return { reg, slideId, webIds, claimIds };
}

const VERDICT_LABEL: Record<string, string> = { supported: "✅ Supported", contradicted: "❌ Contradicted", unverifiable: "❔ Unverifiable" };

/** Other mentions whose value really differs from the main one (same-value repeats aren't conflicts). */
function conflicting(f: CheckedField) {
  if (!f.conflict) return [];
  const main = f.value ?? parseNumber(f.value_text);
  return f.other_mentions.filter((m) => {
    const v = parseNumber(m.value_text);
    return main === null || v === null || differs(main, v);
  });
}

export function snapshotTable(i: MemoInputs, slideId: Map<number, string>): string {
  const rows = FIELD_KEYS.filter((k) => !SNAPSHOT_SKIP.includes(k) && i.fields[k]).map((k) => {
    const f = i.fields[k]!;
    const others = conflicting(f);
    const notes = [
      i.edited.has(k) ? "edited by analyst" : null,
      others.length ? `deck also says ${others.map((m) => `${m.value_text} (slide ${m.slide})`).join(", ")}` : null,
      f.confidence === "low" ? "low confidence" : null,
    ].filter(Boolean);
    const cites = [...new Set([f.slide, ...others.map((m) => m.slide)].flatMap((n) => (slideId.has(n) ? [`[${slideId.get(n)}]`] : [])))].join("");
    return `| ${FIELD_LABELS[k]} | ${cell(f.value_text)}${f.period ? ` (${cell(f.period)})` : ""} | ${cites} | ${notes.join("; ")} |`;
  });
  return rows.length ? `| Item | Value | Source | Notes |\n|---|---|---|---|\n${rows.join("\n")}` : "No numbers were extracted from the deck.";
}

export function claimsTable(i: MemoInputs, claimIds: Array<{ own: string | null; evidence: string[] }>): string {
  if (!i.claims.length) return "No claims were extracted.";
  const order = { contradicted: 0, unverifiable: 1, supported: 2 } as Record<string, number>;
  const rows = i.claims
    .map((c, n) => ({ c, ids: claimIds[n] }))
    .sort((a, b) => (order[a.c.verdict ?? "unverifiable"] ?? 1) - (order[b.c.verdict ?? "unverifiable"] ?? 1))
    .map(({ c, ids }) => {
      const cites = [ids.own, ...ids.evidence].filter((x, k, a): x is string => !!x && a.indexOf(x) === k).map((x) => `[${x}]`).join("");
      return `| ${cell(c.text)} | ${VERDICT_LABEL[c.verdict ?? ""] ?? "Not checked"} | ${cell(c.rationale ?? "")} | ${cites} |`;
    });
  return `| Claim (from the deck) | Verdict | Why | Sources |\n|---|---|---|---|\n${rows.join("\n")}`;
}

function bullets(items: string[]): string {
  return items.length ? items.map((x) => `- ${x.trim()}`).join("\n") : "- Not enough evidence.";
}

/** Assemble the memo markdown. Model prose is cleaned of citations to unknown ids. */
export function assembleMemo(i: MemoInputs, draft: MemoDraft, built: ReturnType<typeof buildRegistry>): { body: string; warnings: string[] } {
  const known = built.reg.list().map((s) => s.id);
  const prose = (t: string) => dropUnknownCitations(splitCitations(t.trim()), known);
  const team = prose(draft.team);
  const narrative = [prose(draft.recommendation_reason), prose(draft.summary), team, prose(draft.market), prose(draft.product_traction), ...draft.risks.map(prose)].join("\n");

  const rawText = [draft.recommendation_reason, draft.summary, draft.team, draft.market, draft.product_traction, ...draft.risks].join("\n");
  const report = validateCitations(narrative, known);
  const warnings = [
    ...validateCitations(rawText, known).unknown.map((id) => `Removed a citation to unknown source ${id}`),
    ...report.uncitedNumeric.map((s) => `Uncited sentence with a number: "${s.slice(0, 120)}"`),
  ];

  const body = `# ${i.company} — first-pass memo

> **For human review.** Generated by AI from the pitch deck and public web pages on ${i.asOf}. Deck statements are the company's own claims. Check the sources before relying on it.

## Recommendation: ${RECOMMENDATION_LABELS[draft.recommendation]}

${prose(draft.recommendation_reason)}

## Summary

${prose(draft.summary)}

## Snapshot (from the deck)

${snapshotTable(i, built.slideId)}

## Team

${team} ${TEAM_DISCLAIMER}

## Market

${prose(draft.market)}

## Product and traction

${prose(draft.product_traction)}

## Claims vs evidence

${claimsTable(i, built.claimIds)}

## Risks

${bullets(draft.risks.map(prose))}

## Questions for the founder

${bullets(draft.questions.map((q) => q.trim()))}
`;
  return { body, warnings };
}

function promptParts(i: MemoInputs, built: ReturnType<typeof buildRegistry>) {
  const numbers = FIELD_KEYS.filter((k) => i.fields[k])
    .map((k) => {
      const f = i.fields[k]!;
      const id = built.slideId.get(f.slide);
      const conflict = conflicting(f).length ? ` (deck also says ${conflicting(f).map((m) => `${m.value_text} [${built.slideId.get(m.slide) ?? "?"}]`).join(", ")} — inconsistent)` : "";
      return `- ${FIELD_LABELS[k]}: ${f.value_text}${f.period ? ` (${f.period})` : ""} [${id ?? "?"}]${conflict}${i.edited.has(k) ? " (edited by analyst)" : ""}`;
    })
    .join("\n");
  const claims = i.claims
    .map((c, n) => {
      const ids = [built.claimIds[n].own, ...built.claimIds[n].evidence].filter(Boolean).map((x) => `[${x}]`).join("");
      return `- "${c.text}" — ${c.verdict ?? "not checked"}${c.rationale ? `: ${c.rationale}` : ""} ${ids}`;
    })
    .join("\n");
  const docs = built.reg
    .list()
    .map((s: Source) => {
      const attrs = s.kind === "slide" ? `deck slide ${s.slide ?? "?"}` : `web page: ${s.title}${s.url ? ` (${s.url})` : ""}${s.date ? `, ${s.date}` : ""}`;
      return `<document id="${s.id}" source="${attrs.replace(/"/g, "'")}">\n${s.text}\n</document>`;
    })
    .join("\n");
  return { numbers, claims, docs };
}

export async function writeMemo(i: MemoInputs) {
  const built = buildRegistry(i);
  const res = await generateJSON({
    tier: "main",
    system: MEMO_SYSTEM,
    prompt: memoPrompt({ company: i.company, asOf: i.asOf, ...promptParts(i, built) }),
    schema: MemoDraftSchema,
    schemaName: "memo",
    maxTokens: 12_000,
    temperature: 0.2,
  });
  const { body, warnings } = assembleMemo(i, res.data, built);
  const sources: MemoSources = { items: built.reg.list(), warnings, model: res.model };
  return { body, sources, recommendation: res.data.recommendation, provider: res.provider, model: res.model };
}

async function webPassages(client: SupabaseClient, teamId: string, dealId: string, company: string, f: Record<FieldKey, CheckedField | null>, founders: string[]) {
  const sector = f.sector?.value_text ?? f.one_liner?.value_text ?? "";
  const queries = [
    `${sector} market size growth`,
    `${company} competitors alternatives`,
    `${founders.join(", ")} ${company} founder experience`,
    `${company} customers funding news`,
  ];
  const results = await Promise.all(queries.map((query) => hybridSearch(client, { teamId, dealId, query, kinds: ["web_page"], includeFundMemory: false, matchCount: 3 })));
  const seen = new Set<string>();
  return results.flat().flatMap((p) => {
    if (seen.has(p.id)) return [];
    seen.add(p.id);
    const m = p.metadata as { title?: string; url?: string; published?: string | null };
    return [{ key: p.id, title: m.title ?? "Web page", url: m.url ?? null, date: m.published ?? null, text: p.text }];
  });
}

export async function runMemo(client: SupabaseClient, input: { teamId: string; dealId: string }) {
  const { data: deal } = await client.from("deals").select("company_name").eq("id", input.dealId).single();
  const company = deal?.company_name ?? "The company";
  const slides = await loadDeckSlides(client, input.dealId);
  const { data: ext } = await client.from("extractions").select("json, edited_json, created_at").eq("deal_id", input.dealId).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (!ext) throw new Error("Extract the deck before writing the memo");
  const json = ext.json as CheckedExtraction;
  const edited = (ext.edited_json ?? null) as Partial<Record<FieldKey, Partial<CheckedField>>> | null;
  const fields = effectiveFields(json, edited);
  const { data: claims } = await client.from("claims").select("text, slide, quote, verdict, rationale, evidence").eq("deal_id", input.dealId).order("slide");
  const web = await webPassages(client, input.teamId, input.dealId, company, fields, (json.team ?? []).map((t) => t.name));

  const memo = await writeMemo({
    company,
    asOf: new Date().toISOString().slice(0, 10),
    slides,
    fields,
    edited: new Set(Object.keys(edited ?? {})),
    claims: (claims ?? []) as ClaimForMemo[],
    web,
  });

  const { error } = await client.from("memos").insert({ deal_id: input.dealId, team_id: input.teamId, body_md: memo.body, sources: memo.sources, recommendation: memo.recommendation });
  if (error) throw new Error(`saving memo failed: ${error.message}`);
  await client.from("deals").update({ recommendation: memo.recommendation }).eq("id", input.dealId);
  return memo;
}
