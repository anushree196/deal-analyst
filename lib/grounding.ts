// Grounding check: does each extracted quote really appear on the slide it cites, and does the
// extracted value appear in that quote? Deterministic, no model calls.
import { digitGroups } from "./numbers";
import type { Grounding } from "./schemas/deal";

export function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/[‘’‚‛]/g, "'")
    .replace(/[“”„]/g, '"')
    .replace(/[‐-―−]/g, "-")
    .replace(/(\d),(?=\d{3}\b)/g, "$1") // 18,400 → 18400
    .replace(/[^\p{L}\p{N}$%₹€£.\-]+/gu, " ")
    .replace(/(^|\s)[.\-]+|[.\-]+(?=\s|$)/g, " ") // stray punctuation at word edges
    .replace(/\s+/g, " ")
    .trim();
}

function tokens(s: string): string[] {
  return normalize(s).split(" ").filter(Boolean);
}

/**
 * How much of `quote` appears in `haystack`: 1 for an exact (normalised) substring, otherwise the
 * best share of quote tokens found in any window of similar length.
 */
export function quoteScore(quote: string, haystack: string): number {
  const q = normalize(quote);
  if (!q) return 0;
  const h = normalize(haystack);
  if (h.includes(q)) return 1;
  const qt = tokens(quote);
  const ht = tokens(haystack);
  if (!ht.length) return 0;
  const win = Math.min(ht.length, qt.length + 3);
  let best = 0;
  for (let i = 0; i + win <= ht.length || i === 0; i++) {
    const bag = new Map<string, number>();
    for (const t of ht.slice(i, i + win)) bag.set(t, (bag.get(t) ?? 0) + 1);
    let hit = 0;
    for (const t of qt) {
      const n = bag.get(t) ?? 0;
      if (n > 0) {
        hit++;
        bag.set(t, n - 1);
      }
    }
    best = Math.max(best, hit / qt.length);
    if (best === 1 || i + win >= ht.length) break;
  }
  return best;
}

export const VERIFIED = 0.9;
export const PARTIAL = 0.6;

/**
 * @param slideTexts slide number → searchable slide text (text + tables + chart values)
 * @param valueText the value as written, checked to appear in the quote (skip with null)
 */
export function checkQuote(quote: string, slide: number, slideTexts: Map<number, string>, valueText: string | null): Grounding {
  const own = quoteScore(quote, slideTexts.get(slide) ?? "");
  const nq = normalize(quote);
  const digits = valueText ? digitGroups(valueText) : [];
  const value_in_quote = digits.every((d) => nq.includes(d.replace(/\.0+$/, "")));

  if (own >= VERIFIED) return { status: "verified", score: own, found_on: null, value_in_quote };
  let bestSlide: number | null = null;
  let bestScore = 0;
  for (const [n, text] of slideTexts) {
    if (n === slide) continue;
    const s = quoteScore(quote, text);
    if (s > bestScore) [bestSlide, bestScore] = [n, s];
  }
  if (bestScore >= VERIFIED) return { status: "wrong_slide", score: bestScore, found_on: bestSlide, value_in_quote };
  if (own >= PARTIAL) return { status: "partial", score: own, found_on: null, value_in_quote };
  return { status: "not_found", score: own, found_on: null, value_in_quote };
}

/** Lower confidence when the quote doesn't hold up. */
export function adjustConfidence(c: "high" | "medium" | "low", g: Grounding): "high" | "medium" | "low" {
  if (g.status === "not_found" || g.status === "wrong_slide" || !g.value_in_quote) return "low";
  if (g.status === "partial" && c === "high") return "medium";
  return c;
}
