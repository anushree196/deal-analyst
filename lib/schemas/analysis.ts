import { z } from "zod";
import type { Source } from "../citations";
import type { Dimension, Weights } from "./thesis";

export const CONFIDENCE = ["low", "medium", "high"] as const;
export type Confidence = (typeof CONFIDENCE)[number];

// What each agent returns. Kept flat and small for Gemini's schema limits.
export const AgentOutputSchema = z.object({
  score: z.number().int().min(1).max(5).nullable(),
  confidence: z.enum(CONFIDENCE),
  summary: z.string(),
  strengths: z.array(z.string()),
  gaps: z.array(z.string()),
  follow_up_queries: z.array(z.string()),
});
export type AgentOutput = z.infer<typeof AgentOutputSchema>;

export const CRITERION_TYPES = ["must_have", "nice_to_have", "red_flag"] as const;
export const ThesisFitOutputSchema = AgentOutputSchema.extend({
  criteria: z.array(
    z.object({
      criterion: z.string(),
      type: z.enum(CRITERION_TYPES),
      /** must-have / nice-to-have: yes = met. red flag: yes = present. */
      status: z.enum(["yes", "no", "unknown"]),
      note: z.string(),
    }),
  ),
});
export type ThesisFitOutput = z.infer<typeof ThesisFitOutputSchema>;
export type Criterion = ThesisFitOutput["criteria"][number];

/** analyses.sources for a scored dimension. */
export interface DimensionDetail {
  sources: Source[];
  strengths: string[];
  gaps: string[];
  criteria?: Criterion[];
  /** Why the score was changed in code, if it was (e.g. capped by a red flag). */
  adjustments?: string[];
  model?: string;
}

/** analyses.sources for dimension = "overall". */
export interface OverallDetail {
  overall: number | null;
  weights: Weights;
  used: Partial<Record<Dimension, number>>;
  thesis: string | null;
}

export const DIMENSION_LABELS: Record<Dimension, string> = {
  team: "Team",
  market: "Market",
  product: "Product",
  traction: "Traction",
  thesis_fit: "Thesis fit",
};
