import { z } from "zod";
import type { Source } from "../citations";

export const RECOMMENDATIONS = ["pursue", "dig_deeper", "pass"] as const;
export type Recommendation = (typeof RECOMMENDATIONS)[number];
export const RECOMMENDATION_LABELS: Record<Recommendation, string> = { pursue: "Pursue", dig_deeper: "Dig deeper", pass: "Pass" };

// What the model writes. Numbers tables, the claims table and the source list are built in code
// from structured data, so the model only writes prose (every sentence cited).
export const MemoDraftSchema = z.object({
  recommendation: z.enum(RECOMMENDATIONS),
  recommendation_reason: z.string(),
  summary: z.string(),
  team: z.string(),
  market: z.string(),
  product_traction: z.string(),
  risks: z.array(z.string()),
  questions: z.array(z.string()),
});
export type MemoDraft = z.infer<typeof MemoDraftSchema>;

/** memos.sources */
export interface MemoSources {
  items: Source[];
  warnings: string[];
  model: string;
  /** Factual sentences without a source left in the memo (memo v2 removes them, so 0). */
  uncited?: number;
}
