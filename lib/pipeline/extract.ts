// Stage 2 — EXTRACT. Slides → structured numbers and claims (JSON schema), each tied to a slide
// and quote, then a deterministic grounding check. Uses the lite model on the stored slide text
// (no PDF re-read), so it's cheap and can fall back to Groq.
import type { SupabaseClient } from "@supabase/supabase-js";
import { adjustConfidence, checkQuote } from "../grounding";
import { generateJSON } from "../llm";
import { differentPeriods, differs, digitGroups, parseNumber } from "../numbers";
import { EXTRACT_SYSTEM, extractPrompt } from "../prompts/extract";
import {
  fromModel,
  ModelExtractionSchema,
  FIELD_KEYS,
  FIELD_LABELS,
  type CheckedExtraction,
  type CheckedField,
  type Extraction,
  type FieldKey,
} from "../schemas/deal";
import { slideSearchText, type Slide } from "../schemas/slides";

/** Claim category for the deck disagreeing with itself (set by extraction, not the model). */
export const CONSISTENCY = "consistency";

/**
 * A series over time, not two slides disagreeing: both values in one quoted row ("LTV / CAC 2.5
 * 2.6 4.4" for Q1-Q3), or a dated value with others on the same slide.
 */
function oneSeries(f: { value_text: string; quote: string; slide: number; period: string | null }, m: { value_text: string; quote: string; slide: number }): boolean {
  // A dated value with other values on the same slide: a table or chart over time ("Q3 17").
  if (f.period && m.slide === f.slide) return true;
  const a = digitGroups(f.value_text);
  const b = digitGroups(m.value_text);
  const inBoth = (q: string) => {
    const g = new Set(digitGroups(q));
    return a.length > 0 && b.length > 0 && a.every((x) => g.has(x)) && b.every((x) => g.has(x));
  };
  return inBoth(f.quote) && inBoth(m.quote);
}

/** Grounding + conflict detection. Pure: easy to test. */
export function checkExtraction(raw: Extraction, slides: Slide[]): CheckedExtraction {
  const texts = new Map(slides.map((s) => [s.number, slideSearchText(s)]));
  const warnings: string[] = [];
  const fields = {} as Record<FieldKey, CheckedField | null>;

  for (const key of FIELD_KEYS) {
    const f = raw.fields[key];
    if (!f) {
      fields[key] = null;
      continue;
    }
    const label = FIELD_LABELS[key];
    const grounding = checkQuote(f.quote, f.slide, texts, f.value_text);
    const main = f.value ?? parseNumber(f.value_text);
    const conflict =
      main !== null &&
      f.other_mentions.some((m) => {
        const v = parseNumber(m.value_text);
        // "120% at 6 months" vs "150% at 1 year" are two periods, not a contradiction.
        return v !== null && differs(main, v) && !differentPeriods(f.quote, m.quote) && !oneSeries(f, m);
      });
    fields[key] = { ...f, confidence: adjustConfidence(f.confidence, grounding), grounding, conflict };

    if (grounding.status === "wrong_slide") warnings.push(`${label}: quote cited on slide ${f.slide} was found on slide ${grounding.found_on}`);
    else if (grounding.status === "not_found") warnings.push(`${label}: quote not found on slide ${f.slide}`);
    else if (!grounding.value_in_quote) warnings.push(`${label}: value "${f.value_text}" is not in its quote`);
    if (conflict) {
      const others = f.other_mentions.map((m) => `${m.value_text} (slide ${m.slide})`).join(", ");
      warnings.push(`${label}: deck disagrees with itself — ${f.value_text} (slide ${f.slide}) vs ${others}`);
    }
  }

  const claim_grounding = raw.claims.map((c) => checkQuote(c.quote, c.slide, texts, null));
  claim_grounding.forEach((g, i) => {
    if (g.status === "not_found") warnings.push(`Claim "${raw.claims[i].text.slice(0, 60)}": quote not found on slide ${raw.claims[i].slide}`);
  });

  return { ...raw, fields, claim_grounding, warnings };
}

/** Edited values (Numbers tab) win over extracted ones. Later stages read this. */
export function effectiveFields(json: CheckedExtraction, edited: Partial<Record<FieldKey, Partial<CheckedField>>> | null) {
  const out = { ...json.fields };
  for (const [k, patch] of Object.entries(edited ?? {}) as Array<[FieldKey, Partial<CheckedField>]>) {
    const base = out[k];
    out[k] = base
      ? { ...base, ...patch, confidence: "high" }
      : ({ value_text: "", value: null, unit: null, period: null, slide: 0, quote: "", other_mentions: [], conflict: false, grounding: { status: "verified", score: 1, found_on: null, value_in_quote: true }, ...patch, confidence: "high" } as CheckedField);
  }
  return out;
}

export interface ExtractResult {
  extractionId: string;
  checked: CheckedExtraction;
  provider: string;
  model: string;
}

export async function loadDeckSlides(client: SupabaseClient, dealId: string): Promise<Slide[]> {
  const { data: docs, error } = await client.from("documents").select("id").eq("deal_id", dealId).eq("kind", "deck").eq("status", "ready");
  if (error) throw new Error(error.message);
  if (!docs?.length) throw new Error("No deck has been read for this deal yet");
  const { data: rows, error: e2 } = await client
    .from("slides")
    .select("number, title, text, tables, chart_values, image_heavy")
    .in("document_id", docs.map((d) => d.id))
    .order("number");
  if (e2) throw new Error(e2.message);
  return (rows ?? []).map((r) => ({ ...r, tables: r.tables ?? [], chart_values: r.chart_values ?? [], visual_notes: null }) as Slide);
}

export async function runExtract(client: SupabaseClient, input: { teamId: string; dealId: string }): Promise<ExtractResult> {
  const slides = await loadDeckSlides(client, input.dealId);
  const { data: deal } = await client.from("deals").select("company_name").eq("id", input.dealId).single();

  const res = await generateJSON({
    tier: "lite",
    system: EXTRACT_SYSTEM,
    prompt: extractPrompt(slides, deal?.company_name),
    schema: ModelExtractionSchema,
    schemaName: "extraction",
    maxTokens: 16_000,
  });
  const checked = checkExtraction(fromModel(res.data), slides);

  const { data: row, error } = await client
    .from("extractions")
    .insert({ deal_id: input.dealId, team_id: input.teamId, json: checked })
    .select("id")
    .single();
  if (error) throw new Error(`saving extraction failed: ${error.message}`);

  // Claims table: replaced on each run; verdicts are filled by the claim checker (1.6).
  await client.from("claims").delete().eq("deal_id", input.dealId);
  const claimRows: Array<Record<string, unknown>> = checked.claims.map((c) => ({
    deal_id: input.dealId,
    team_id: input.teamId,
    text: c.text,
    category: c.category,
    slide: c.slide,
    quote: c.quote,
    // Same keys on every row: a multi-row insert fills missing keys with null (evidence is not null).
    verdict: null,
    rationale: null,
    evidence: [],
  }));
  // Cross-slide conflicts are contradicted by the deck itself: decided here, no model call.
  for (const key of FIELD_KEYS) {
    const f = checked.fields[key];
    if (!f?.conflict) continue;
    for (const m of f.other_mentions) {
      if (!differs(f.value ?? parseNumber(f.value_text) ?? NaN, parseNumber(m.value_text) ?? NaN) || differentPeriods(f.quote, m.quote) || oneSeries(f, m)) continue;
      claimRows.push({
        deal_id: input.dealId,
        team_id: input.teamId,
        text: `${FIELD_LABELS[key]} is ${f.value_text} (slide ${f.slide}) but ${m.value_text} on slide ${m.slide}`,
        category: CONSISTENCY,
        slide: m.slide,
        quote: m.quote,
        verdict: "contradicted",
        rationale: `The deck gives two different values: ${f.value_text} on slide ${f.slide} and ${m.value_text} on slide ${m.slide}.`,
        evidence: [
          { kind: "slide", title: `Slide ${f.slide}`, slide: f.slide, text: f.quote },
          { kind: "slide", title: `Slide ${m.slide}`, slide: m.slide, text: m.quote },
        ],
      });
    }
  }
  if (claimRows.length) {
    const { error: ce } = await client.from("claims").insert(claimRows);
    if (ce) throw new Error(`saving claims failed: ${ce.message}`);
  }

  // Fill empty deal fields from the deck.
  const f = checked.fields;
  const patch: Record<string, string> = {};
  if (f.sector?.value_text) patch.sector = f.sector.value_text;
  if (f.stage?.value_text) patch.stage = f.stage.value_text;
  if (f.geography?.value_text) patch.geography = f.geography.value_text;
  if (Object.keys(patch).length) {
    const { data: current } = await client.from("deals").select("sector, stage, geography").eq("id", input.dealId).single();
    const fill = Object.fromEntries(Object.entries(patch).filter(([k]) => !(current as Record<string, string | null> | null)?.[k]));
    if (Object.keys(fill).length) await client.from("deals").update(fill).eq("id", input.dealId);
  }

  return { extractionId: row.id, checked, provider: res.provider, model: res.model };
}
