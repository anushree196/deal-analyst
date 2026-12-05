import { z } from "zod";

export const VERDICTS = ["supported", "contradicted", "unverifiable"] as const;
export type Verdict = (typeof VERDICTS)[number];

// What the claim checker returns for one batch. Kept small (Gemini/Groq schema limits).
export const VerdictBatchSchema = z.object({
  verdicts: z.array(
    z.object({
      claim_id: z.string(), // "C1"
      verdict: z.enum(VERDICTS),
      rationale: z.string(),
      sources: z.array(z.string()), // ["S2", "S5"]
    }),
  ),
});
export type VerdictBatch = z.infer<typeof VerdictBatchSchema>;

/** Stored in claims.evidence: the sources a verdict rests on. */
export interface EvidenceItem {
  kind: "slide" | "web_page" | string;
  title: string;
  slide?: number | null;
  url?: string | null;
  date?: string | null;
  text: string;
}
