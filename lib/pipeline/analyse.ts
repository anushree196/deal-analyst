// Stage — ANALYSIS AGENTS + THESIS-WEIGHTED SCORING (PLAN.md 7.4, section 8).
// Five agents (team, market, product, traction, thesis fit) run in parallel on Flash-Lite (500
// free requests/day; Flash's 20/day is kept for reading PDFs and the memo). Each gets evidence
// retrieved for its dimension, the checked numbers and claim verdicts, and may ask for one more
// round of searches when evidence is thin. Rules are enforced in code, not trusted to the model:
// uncited score → null; thesis red flag present → fit ≤ 2; must-have missing → fit ≤ 3; team
// text that mentions schools, age, gender etc. is regenerated, then stripped.
import type { SupabaseClient } from "@supabase/supabase-js";
import { citedIds, dropUnknownCitations, sentences, SourceRegistry, splitCitations, type Source } from "../citations";
import { getThesis, type SimilarDeal } from "../fund";
import { generateJSON } from "../llm";
import { agentPrompt, agentSystem } from "../prompts/scoring";
import { hybridSearch, type DocKind, type Passage } from "../retrieval";
import {
  AgentOutputSchema,
  ThesisFitOutputSchema,
  type AgentOutput,
  type Criterion,
  type DimensionDetail,
  type OverallDetail,
} from "../schemas/analysis";
import type { EvidenceItem } from "../schemas/claims";
import { FIELD_KEYS, FIELD_LABELS, type CheckedExtraction, type CheckedField, type FieldKey } from "../schemas/deal";
import { DEFAULT_WEIGHTS, DIMENSIONS, normaliseWeights, type Dimension, type Thesis, type Weights } from "../schemas/thesis";
import { PAST_DEALS } from "./compare";
import { CONSISTENCY, effectiveFields } from "./extract";

const PASSAGE_CHARS = 550;
const PER_QUERY = 5;
const MAX_PASSAGES = 12;

/** What each agent searches for first. `{c}` = company, `{s}` = sector / one-liner. */
const QUERIES: Record<Dimension, { kinds: DocKind[]; queries: string[] }> = {
  team: { kinds: ["deck", "web_page", "bio"], queries: ["{c} founders team experience prior roles", "team background built previously industry years"] },
  market: { kinds: ["deck", "web_page"], queries: ["{s} market size growth", "buyers budget demand regulation {s}"] },
  product: { kinds: ["deck", "web_page"], queries: ["{c} product how it works technology", "{c} competitors alternatives differentiation"] },
  traction: { kinds: ["deck", "web_page", "financials"], queries: ["revenue ARR paying customers growth retention", "{c} customers pilots contracts pricing"] },
  thesis_fit: { kinds: ["deck", "web_page"], queries: ["{s} business model revenue software services", "{c} buyers budget regulation hardware"] },
};

// ---------------------------------------------------------------- pure rules

const BIAS_TERMS = [
  /\b(universit(y|ies)|college|alma mater|ivy league|IIT|IIM|BITS|Stanford|Harvard|MIT|Oxford|Cambridge|Wharton|INSEAD|graduated|graduate of|degree from|PhD from|MBA from)\b/i,
  /\b(\d{2}[- ]year[- ]old|aged? \d{2}|young|older|youthful|elderly)\b/i,
  /\b(male|female|woman|women|man|men|gender|ethnic\w*|race|caste|religio\w*|nationality|immigrant|accent|married|mother|father|family)\b/i,
  /\b(pedigree|prestigious|elite|top-tier (school|firm|employer)|ex-(Google|McKinsey|Goldman))\b/i,
];

const SCHOOLS = String.raw`IIT|IIM|BITS|Stanford|Harvard|MIT|Oxford|Cambridge|Wharton|INSEAD|Yale|Princeton|Berkeley|Caltech|Columbia|LSE|Ivy League`;
const DEGREES = String.raw`MBA|PhD|Ph\.D\.?|BTech|B\.Tech|MTech|M\.Tech|BSc|MSc|BA|MA|BS|MS`;
const EDU_WORDS = String.raw`universit(?:y|ies)|college|school|alma mater|alumn\w*|graduat\w*|degree|${DEGREES}|${SCHOOLS}`;

/**
 * Removes education / pedigree mentions before the scoring agents read a text (PLAN.md 8: never
 * school prestige). Done on the input so a school name can't sway a score even if the model
 * ignores the rule; the counterfactual eval showed it did. Pure.
 */
export function redactPedigree(text: string): string {
  return text
    .replace(new RegExp(String.raw`\s*\([^()]*\b(?:${EDU_WORDS})\b[^()]*\)`, "gi"), "")
    .replace(new RegExp(String.raw`\b(?:graduated from|graduate of|degree from|studied at|alumn\w* of)\s+(?:the\s+)?[A-Z][\w&.-]*(?:\s+[A-Z][\w&.-]*){0,4}`, "g"), "[education omitted]")
    .replace(new RegExp(String.raw`\b(?:${DEGREES})\s+(?:from|at)\s+[A-Z][\w&.-]*(?:\s+[A-Z][\w&.-]*){0,4}`, "g"), "[education omitted]")
    .replace(new RegExp(String.raw`\b(?:${SCHOOLS})\b(?:\s+[A-Z][\w&.-]*){0,3}(?:\s+(?:${DEGREES}))?\b`, "g"), "[education omitted]");
}

/** Sentences that break the bias rules (PLAN.md section 8). Pure. */
export function biasViolations(text: string): string[] {
  return sentences(text).filter((s) => BIAS_TERMS.some((re) => re.test(s)));
}

/** Removes sentences that break the bias rules. */
export function stripBias(text: string): string {
  let out = text;
  for (const s of biasViolations(text)) out = out.replace(s, "");
  return out.replace(/\s{2,}/g, " ").trim();
}

/** Applies the code-side scoring rules to one agent's output. Pure. */
export function enforceScore(dimension: Dimension, out: AgentOutput & { criteria?: Criterion[] }): { score: number | null; adjustments: string[] } {
  const adjustments: string[] = [];
  let score = out.score;
  if (score !== null && !citedIds([out.summary, ...out.strengths, ...out.gaps].join(" ")).length) {
    adjustments.push("Score removed: no source was cited.");
    score = null;
  }
  if (dimension === "thesis_fit" && score !== null && out.criteria) {
    const flags = out.criteria.filter((c) => c.type === "red_flag" && c.status === "yes");
    const missing = out.criteria.filter((c) => c.type === "must_have" && c.status === "no");
    if (flags.length && score > 2) {
      adjustments.push(`Capped at 2: thesis red flag present (${flags.map((f) => f.criterion).join("; ")}).`);
      score = 2;
    } else if (missing.length && score > 3) {
      adjustments.push(`Capped at 3: must-have not met (${missing.map((m) => m.criterion).join("; ")}).`);
      score = 3;
    }
  }
  return { score, adjustments };
}

/**
 * Overall score: thesis-weighted mean of the scored dimensions (weights re-scaled over the ones
 * that have a score). Null when fewer than 3 dimensions could be scored. One decimal. Pure.
 */
export function overallScore(scores: Partial<Record<Dimension, number | null>>, weights: Weights): { overall: number | null; used: Partial<Record<Dimension, number>> } {
  const used: Partial<Record<Dimension, number>> = {};
  let total = 0;
  let wsum = 0;
  for (const d of DIMENSIONS) {
    const s = scores[d];
    if (s == null) continue;
    used[d] = weights[d];
    total += s * weights[d];
    wsum += weights[d];
  }
  if (Object.keys(used).length < 3 || wsum === 0) return { overall: null, used };
  // Epsilon: 2.85 is stored as 2.8499… and would round down.
  return { overall: Math.round((total / wsum) * 10 + 1e-9) / 10, used };
}

export function thesisText(t: Thesis): string {
  const list = (title: string, xs: string[]) => (xs.length ? `${title}:\n${xs.map((x) => `- ${x}`).join("\n")}` : `${title}: (none)`);
  return [
    `${t.fund_name || "The fund"}: ${t.focus}`,
    `Stages: ${t.stages.join(", ") || "any"} · Sectors: ${t.sectors.join(", ") || "any"} · Geographies: ${t.geographies.join(", ") || "any"}`,
    t.cheque_min_usd || t.cheque_max_usd ? `Cheque: $${t.cheque_min_usd ?? "?"}–$${t.cheque_max_usd ?? "?"}` : null,
    list("Must-haves", t.must_haves),
    list("Nice-to-haves", t.nice_to_haves),
    list("Red flags", t.red_flags),
  ]
    .filter(Boolean)
    .join("\n");
}

// ---------------------------------------------------------------- inputs

export interface AnalyseInputs {
  teamId: string;
  dealId: string;
  company: string;
  asOf: string;
  sector: string;
  fields: Record<FieldKey, CheckedField | null>;
  claims: Array<{ text: string; slide: number | null; verdict: string | null; rationale: string | null; category: string | null; evidence: EvidenceItem[] | null }>;
  thesis: Thesis | null;
  pastDeals: SimilarDeal[];
}

function sourceOf(p: Passage): { key: string; src: Omit<Source, "id"> } {
  const m = p.metadata as { title?: string; url?: string; published?: string | null; date?: string | null };
  if (p.kind === "deck") return { key: `slide:${p.slideNumber}`, src: { kind: "slide", title: `Slide ${p.slideNumber}${p.section ? `: ${p.section}` : ""}`, slide: p.slideNumber, text: p.text.slice(0, PASSAGE_CHARS) } };
  if (p.kind === "web_page") return { key: `web:${m.url ?? p.documentId}:${p.id}`, src: { kind: "web_page", title: m.title ?? "Web page", url: m.url ?? null, date: m.published ?? null, documentId: p.documentId, text: p.text.slice(0, PASSAGE_CHARS) } };
  return { key: `doc:${p.id}`, src: { kind: p.kind as Source["kind"], title: m.title ?? p.kind, date: m.date ?? null, documentId: p.documentId, text: p.text.slice(0, PASSAGE_CHARS) } };
}

async function retrieve(client: SupabaseClient, i: AnalyseInputs, d: Dimension, queries: string[]): Promise<Passage[]> {
  const fill = (q: string) => q.replace("{c}", i.company).replace("{s}", i.sector);
  const res = await Promise.all(
    queries.map((q) => hybridSearch(client, { teamId: i.teamId, dealId: i.dealId, query: fill(q), kinds: QUERIES[d].kinds, includeFundMemory: false, matchCount: PER_QUERY })),
  );
  return res.flat();
}

/** One agent: evidence → model → (optional second round with its own queries) → rules. */
async function runAgent(client: SupabaseClient, i: AnalyseInputs, d: Dimension) {
  const reg = new SourceRegistry();
  const slideId = (n: number, quote: string) => reg.add(`slide:${n}`, { kind: "slide", title: `Slide ${n}`, slide: n, text: quote.slice(0, PASSAGE_CHARS) });

  // Structured numbers first: numbers come from extraction with slide + quote, never free text.
  const facts = FIELD_KEYS.filter((k) => i.fields[k])
    .map((k) => {
      const f = i.fields[k]!;
      return `- ${FIELD_LABELS[k]}: ${f.value_text}${f.period ? ` (${f.period})` : ""}${f.conflict ? " (deck is inconsistent about this)" : ""} [${slideId(f.slide, f.quote || f.value_text)}]`;
    })
    .join("\n");
  const claims = i.claims
    .map((c) => {
      const ids = [c.slide != null ? slideId(c.slide, c.text) : null, ...(c.evidence ?? []).slice(0, 2).map((e) => (e.kind === "slide" && e.slide != null ? slideId(e.slide, e.text) : reg.add(`ev:${e.url ?? e.title}`, { kind: "web_page", title: e.title, url: e.url ?? null, date: e.date ?? null, text: e.text.slice(0, PASSAGE_CHARS) })))].filter(Boolean);
      return `- "${redactPedigree(c.text)}" — ${c.verdict ?? "not checked"}${c.rationale ? `: ${redactPedigree(c.rationale)}` : ""} ${ids.map((x) => `[${x}]`).join("")}`;
    })
    .join("\n");

  let thesis: string | undefined;
  if (d === "thesis_fit" && i.thesis) {
    thesis = `${thesisText(i.thesis)} [${reg.add("thesis", { kind: "thesis", title: `${i.thesis.fund_name || "Fund"} thesis`, text: thesisText(i.thesis).slice(0, 1500) })}]`;
    for (const p of i.pastDeals) {
      reg.add(`doc:${p.documentId}`, { kind: "past_memo", title: `${p.title}${p.decision ? ` (${p.decision})` : ""}`, date: p.date, documentId: p.documentId, text: `${p.reason ? `Why comparable: ${p.reason}\n` : ""}${p.passage}`.slice(0, PASSAGE_CHARS) });
    }
  }

  const passages = await retrieve(client, i, d, QUERIES[d].queries);
  const seen = new Set<string>();
  const addPassages = (ps: Passage[]) => {
    for (const p of ps) {
      if (seen.has(p.id) || seen.size >= MAX_PASSAGES * 2) continue;
      seen.add(p.id);
      const { key, src } = sourceOf(p);
      reg.add(key, src);
    }
  };
  addPassages(passages.slice(0, MAX_PASSAGES));

  const docs = () =>
    reg
      .list()
      .map((s) => `<document id="${s.id}" source="${[s.kind === "slide" ? "deck" : s.kind, s.title, s.url, s.date].filter(Boolean).join(" · ").replace(/"/g, "'")}">\n${redactPedigree(s.text)}\n</document>`)
      .join("\n");

  const schema = d === "thesis_fit" ? ThesisFitOutputSchema : AgentOutputSchema;
  const ask = (round: number, extra = "") =>
    generateJSON({
      tier: "lite",
      system: agentSystem(d),
      prompt: agentPrompt({ company: i.company, asOf: i.asOf, dimension: d, facts, claims, thesis, docs: docs(), round }) + extra,
      schema,
      schemaName: d,
      maxTokens: 3000,
      temperature: 0.1,
    });

  let res = await ask(0);
  let calls = 1;
  const follow = res.data.follow_up_queries.filter((q) => q.trim()).slice(0, 2);
  if (follow.length) {
    addPassages(await retrieve(client, i, d, follow));
    res = await ask(1);
    calls++;
  }
  let out = res.data as AgentOutput & { criteria?: Criterion[] };

  // Bias rules: one retry with the offending sentences named, then strip what remains.
  const all = (o: AgentOutput) => [o.summary, ...o.strengths, ...o.gaps].join(" ");
  // Checked on the team agent: the one that talks about people ("young market" elsewhere is fine).
  const bad = d === "team" ? biasViolations(all(out)) : [];
  const adjustments: string[] = [];
  if (bad.length) {
    const retry = await ask(1, `\n\nYour previous answer broke the bias rules in: ${bad.map((b) => `"${b}"`).join("; ")}. Answer again without any such content.`);
    calls++;
    out = retry.data as typeof out;
    if (biasViolations(all(out)).length) {
      out = { ...out, summary: stripBias(out.summary), strengths: out.strengths.map(stripBias).filter(Boolean), gaps: out.gaps.map(stripBias).filter(Boolean) };
      adjustments.push("Removed sentences that broke the bias rules.");
    }
  }

  // Keep only citations to sources this agent was given.
  const ids = reg.list().map((s) => s.id);
  const clean = (t: string) => splitCitations(dropUnknownCitations(t, ids)).trim();
  out = { ...out, summary: clean(out.summary), strengths: out.strengths.map(clean), gaps: out.gaps.map(clean) };
  if (d === "thesis_fit" && !i.thesis) out = { ...out, score: null, summary: "No thesis saved for this workspace, so fit can't be judged. Add one on the Fund page." };

  const rule = enforceScore(d, out);
  const cited = new Set(citedIds([out.summary, ...out.strengths, ...out.gaps].join(" ")));
  const detail: DimensionDetail = {
    sources: reg.list().filter((s) => cited.has(s.id)),
    strengths: out.strengths,
    gaps: out.gaps,
    ...(out.criteria ? { criteria: out.criteria } : {}),
    adjustments: [...adjustments, ...rule.adjustments],
    model: res.model,
  };
  return { dimension: d, score: rule.score, confidence: out.confidence, summary: out.summary, detail, calls, provider: res.provider };
}

export type AgentResult = Awaited<ReturnType<typeof runAgent>>;

export async function analyse(client: SupabaseClient, i: AnalyseInputs, dims: readonly Dimension[] = DIMENSIONS) {
  const results = await Promise.all(dims.map((d) => runAgent(client, i, d)));
  const weights = i.thesis ? normaliseWeights(i.thesis.weights) : DEFAULT_WEIGHTS;
  const scores = Object.fromEntries(results.map((r) => [r.dimension, r.score])) as Partial<Record<Dimension, number | null>>;
  const { overall, used } = overallScore(scores, weights);
  const overallDetail: OverallDetail = { overall, weights, used, thesis: i.thesis?.fund_name ?? null };
  return { results, overall: overallDetail, calls: results.reduce((a, r) => a + r.calls, 0) };
}

export async function loadAnalyseInputs(client: SupabaseClient, input: { teamId: string; dealId: string }, thesisOverride?: Thesis | null): Promise<AnalyseInputs> {
  const [{ data: deal }, { data: ext }, { data: claims }, { data: past }, thesis] = await Promise.all([
    client.from("deals").select("company_name, sector").eq("id", input.dealId).single(),
    client.from("extractions").select("json, edited_json").eq("deal_id", input.dealId).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    client.from("claims").select("text, slide, verdict, rationale, category, evidence").eq("deal_id", input.dealId).order("slide"),
    client.from("analyses").select("sources").eq("deal_id", input.dealId).eq("dimension", PAST_DEALS).maybeSingle(),
    thesisOverride === undefined ? getThesis(client, input.teamId).then((t) => t?.json ?? null) : Promise.resolve(thesisOverride),
  ]);
  if (!ext) throw new Error("Extract the deck before scoring");
  const fields = effectiveFields(ext.json as CheckedExtraction, (ext.edited_json ?? null) as Partial<Record<FieldKey, Partial<CheckedField>>> | null);
  return {
    teamId: input.teamId,
    dealId: input.dealId,
    company: deal?.company_name ?? "The company",
    asOf: new Date().toISOString().slice(0, 10),
    sector: fields.sector?.value_text ?? fields.one_liner?.value_text ?? deal?.sector ?? "",
    fields,
    // Consistency conflicts are already in the numbers (marked inconsistent).
    claims: ((claims ?? []) as AnalyseInputs["claims"]).filter((c) => c.category !== CONSISTENCY),
    thesis,
    pastDeals: (past?.sources ?? []) as SimilarDeal[],
  };
}

export async function runAnalyse(client: SupabaseClient, input: { teamId: string; dealId: string }) {
  const inputs = await loadAnalyseInputs(client, input);
  const r = await analyse(client, inputs);
  const keep = [...DIMENSIONS, "overall"];
  await client.from("analyses").delete().eq("deal_id", input.dealId).in("dimension", keep);
  const rows = [
    ...r.results.map((x) => ({ deal_id: input.dealId, team_id: input.teamId, dimension: x.dimension, score: x.score, confidence: x.confidence, summary_md: x.summary, sources: x.detail })),
    {
      deal_id: input.dealId,
      team_id: input.teamId,
      dimension: "overall",
      score: r.overall.overall === null ? null : Math.min(5, Math.max(1, Math.round(r.overall.overall))),
      confidence: null,
      summary_md: null,
      sources: r.overall,
    },
  ];
  const { error } = await client.from("analyses").insert(rows);
  if (error) throw new Error(`saving scores failed: ${error.message}`);
  return { ...r, provider: r.results[0]?.provider ?? null };
}
