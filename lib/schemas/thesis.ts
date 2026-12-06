import { z } from "zod";

export const DIMENSIONS = ["team", "market", "product", "traction", "thesis_fit"] as const;
export type Dimension = (typeof DIMENSIONS)[number];

export const WeightsSchema = z.object({
  team: z.number().min(0).max(1),
  market: z.number().min(0).max(1),
  product: z.number().min(0).max(1),
  traction: z.number().min(0).max(1),
  thesis_fit: z.number().min(0).max(1),
});
export type Weights = z.infer<typeof WeightsSchema>;

/** A fund's thesis as structured data (theses.json). Drives thesis fit and score weights. */
export const ThesisSchema = z.object({
  fund_name: z.string().max(120),
  focus: z.string().max(600),
  stages: z.array(z.string().max(60)).max(10),
  sectors: z.array(z.string().max(120)).max(20),
  geographies: z.array(z.string().max(80)).max(20),
  cheque_min_usd: z.number().nonnegative().nullable(),
  cheque_max_usd: z.number().nonnegative().nullable(),
  must_haves: z.array(z.string().max(300)).max(20),
  nice_to_haves: z.array(z.string().max(300)).max(20),
  red_flags: z.array(z.string().max(300)).max(20),
  weights: WeightsSchema,
});
export type Thesis = z.infer<typeof ThesisSchema>;

export const DEFAULT_WEIGHTS: Weights = { team: 0.25, market: 0.2, product: 0.15, traction: 0.25, thesis_fit: 0.15 };

export const EMPTY_THESIS: Thesis = {
  fund_name: "",
  focus: "",
  stages: [],
  sectors: [],
  geographies: [],
  cheque_min_usd: null,
  cheque_max_usd: null,
  must_haves: [],
  nice_to_haves: [],
  red_flags: [],
  weights: DEFAULT_WEIGHTS,
};

/** Weights scaled to sum to 1 (all-zero → defaults). Two decimals. */
export function normaliseWeights(w: Weights): Weights {
  const total = Object.values(w).reduce((a, b) => a + b, 0);
  if (!(total > 0)) return DEFAULT_WEIGHTS;
  const out = Object.fromEntries(Object.entries(w).map(([k, v]) => [k, Math.round((v / total) * 100) / 100])) as Weights;
  return out;
}

export const FUND_DOC_KINDS = ["past_memo", "ic_note", "thesis"] as const;
export type FundDocKind = (typeof FUND_DOC_KINDS)[number];
export const DECISIONS = ["invested", "passed", "other"] as const;
export type Decision = (typeof DECISIONS)[number];
