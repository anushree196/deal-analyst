import { z } from "zod";

// Structured extraction (PLAN.md 7.2). Every value carries the slide and a verbatim quote.

export const MentionSchema = z.object({
  value_text: z.string().describe("The value exactly as written on that slide"),
  slide: z.number().int().describe("Slide number where it appears"),
  quote: z.string().describe("Verbatim text copied from that slide that contains the value"),
});

export const FieldSchema = z.object({
  value_text: z.string().describe("Value as written in the deck, e.g. '$480k', '14 months', '23 paying shippers'"),
  value: z
    .number()
    .nullable()
    .describe("Numeric value in the stated unit: money as the full amount (480000 for $480k), percentages as 78 for 78%, counts as plain numbers. null if not numeric"),
  unit: z.string().nullable().describe("USD, INR, %, months, customers, users, x …"),
  period: z.string().nullable().describe("Date or period the value refers to, e.g. 'Sep 2026', 'monthly', 'by 2030'"),
  slide: z.number().int().describe("Slide number of the main mention"),
  quote: z.string().describe("Verbatim text copied from that slide that contains the value"),
  confidence: z.enum(["high", "medium", "low"]),
  other_mentions: z.array(MentionSchema).describe("Other slides that state this field, especially with a different value"),
});

export const FIELD_KEYS = [
  "company_name",
  "one_liner",
  "sector",
  "stage",
  "geography",
  "founded",
  "round_size",
  "valuation",
  "arr",
  "revenue_growth",
  "burn_monthly",
  "runway_months",
  "customers",
  "users",
  "pricing",
  "gross_margin",
  "net_revenue_retention",
  "unit_economics",
  "tam",
  "sam",
  "som",
  "use_of_funds",
] as const;
export type FieldKey = (typeof FIELD_KEYS)[number];

export const FIELD_LABELS: Record<FieldKey, string> = {
  company_name: "Company",
  one_liner: "One-liner",
  sector: "Sector",
  stage: "Stage",
  geography: "Geography",
  founded: "Founded",
  round_size: "Round size",
  valuation: "Valuation",
  arr: "ARR / revenue",
  revenue_growth: "Growth",
  burn_monthly: "Monthly burn",
  runway_months: "Runway",
  customers: "Paying customers",
  users: "Users",
  pricing: "Pricing",
  gross_margin: "Gross margin",
  net_revenue_retention: "Net revenue retention",
  unit_economics: "Unit economics",
  tam: "TAM",
  sam: "SAM",
  som: "SOM",
  use_of_funds: "Use of funds",
};

export const FieldsSchema = z.object(
  Object.fromEntries(FIELD_KEYS.map((k) => [k, FieldSchema.nullable()])) as Record<FieldKey, z.ZodNullable<typeof FieldSchema>>,
);

export const TeamMemberSchema = z.object({
  name: z.string(),
  role: z.string().nullable(),
  experience: z.string().nullable().describe("Professional experience only: prior roles, years, what they built, outcomes"),
  slide: z.number().int(),
  quote: z.string(),
});

export const CLAIM_CATEGORIES = ["traction", "financial", "market", "product", "team", "competition", "customer", "other"] as const;

export const ClaimSchema = z.object({
  text: z.string().describe("The claim restated as one checkable sentence"),
  category: z.enum(CLAIM_CATEGORIES),
  slide: z.number().int(),
  quote: z.string().describe("Verbatim text from that slide"),
});

export const ExtractionSchema = z.object({
  fields: FieldsSchema,
  market_method: z.string().nullable().describe("How the deck sizes the market (top-down, bottom-up, source named), or null"),
  team: z.array(TeamMemberSchema),
  competitors: z.array(z.object({ name: z.string(), slide: z.number().int(), quote: z.string() })),
  claims: z.array(ClaimSchema).describe("Factual claims an investor would want to verify, 5-15 of them"),
});

// What the model returns. Gemini rejects big schemas ("too many states"), so the model fills one
// compact list of fields (no per-property descriptions; guidance lives in the prompt) and
// fromModel() turns it into the keyed record above.
const ModelFieldSchema = z.object({
  key: z.enum(FIELD_KEYS),
  value_text: z.string(),
  value: z.number().nullable(),
  unit: z.string().nullable(),
  period: z.string().nullable(),
  slide: z.number().int(),
  quote: z.string(),
  confidence: z.enum(["high", "medium", "low"]),
  other_mentions: z.array(z.object({ value_text: z.string(), slide: z.number().int(), quote: z.string() })),
});

export const ModelExtractionSchema = z.object({
  fields: z.array(ModelFieldSchema),
  market_method: z.string().nullable(),
  team: z.array(z.object({ name: z.string(), role: z.string().nullable(), experience: z.string().nullable(), slide: z.number().int(), quote: z.string() })),
  competitors: z.array(z.object({ name: z.string(), slide: z.number().int(), quote: z.string() })),
  claims: z.array(z.object({ text: z.string(), category: z.enum(CLAIM_CATEGORIES), slide: z.number().int(), quote: z.string() })),
});
export type ModelExtraction = z.infer<typeof ModelExtractionSchema>;

export function fromModel(m: ModelExtraction): Extraction {
  const fields = Object.fromEntries(FIELD_KEYS.map((k) => [k, null])) as Extraction["fields"];
  for (const { key, ...f } of m.fields) {
    const existing = fields[key];
    if (!existing) fields[key] = f;
    else existing.other_mentions.push({ value_text: f.value_text, slide: f.slide, quote: f.quote }, ...f.other_mentions);
  }
  return { fields, market_method: m.market_method, team: m.team, competitors: m.competitors, claims: m.claims };
}

export type Field = z.infer<typeof FieldSchema>;
export type Extraction = z.infer<typeof ExtractionSchema>;
export type Claim = z.infer<typeof ClaimSchema>;

// After the grounding check.
export type GroundingStatus = "verified" | "partial" | "wrong_slide" | "not_found";
export interface Grounding {
  status: GroundingStatus;
  score: number;
  found_on: number | null; // slide where the quote was actually found, if different
  value_in_quote: boolean;
}
export type CheckedField = Field & { grounding: Grounding; conflict: boolean };
export interface CheckedExtraction extends Omit<Extraction, "fields"> {
  fields: Record<FieldKey, CheckedField | null>;
  claim_grounding: Grounding[];
  warnings: string[];
}
