// Parse numbers as decks write them: "$480k", "₹4.2 Cr", "1.2M", "78%", "14 months", "$6M post".

const SCALE: Record<string, number> = {
  k: 1e3,
  thousand: 1e3,
  m: 1e6,
  mm: 1e6,
  mn: 1e6,
  million: 1e6,
  b: 1e9,
  bn: 1e9,
  billion: 1e9,
  t: 1e12,
  trillion: 1e12,
  lakh: 1e5,
  lakhs: 1e5,
  lac: 1e5,
  cr: 1e7,
  crore: 1e7,
  crores: 1e7,
};

/** First number in the text with its scale applied, or null. "$480k" → 480000. */
export function parseNumber(text: string): number | null {
  const m = /(-?\d[\d,]*(?:\.\d+)?)\s*(k|thousand|mm|mn|m|million|bn|b|billion|t|trillion|lakhs?|lac|crores?|cr)?\b/i.exec(text.replace(/ /g, " "));
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, ""));
  if (!Number.isFinite(n)) return null;
  const scale = m[2] ? SCALE[m[2].toLowerCase()] ?? 1 : 1;
  return n * scale;
}

/** Digit groups in a value ("$1,240.5k" → ["1240.5"]), used to check a value appears in its quote. */
export function digitGroups(text: string): string[] {
  return (text.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((d) => d.replace(/,/g, ""));
}

/** Two values differ by more than a small rounding tolerance. */
export function differs(a: number, b: number, tolerance = 0.02): boolean {
  if (a === b) return false;
  const scale = Math.max(Math.abs(a), Math.abs(b));
  return scale === 0 ? false : Math.abs(a - b) / scale > tolerance;
}

/**
 * Period qualifiers in a quote that make two values about different things: cohort ages
 * ("at 6 months", "after 1 year") and quarters ("Q3 17", "Q2"). Normalised so "1 year" = "12 months".
 * Calendar dates and fiscal years are left out on purpose: "ARR $1.2M (Nov 2026)" vs "FY2026 exit
 * ARR $840k" is a real disagreement, not two periods.
 */
export function periodTags(text: string): Set<string> {
  const t = text.toLowerCase();
  const tags = new Set<string>();
  for (const m of t.matchAll(/\b(?:at|after)\s+(\d+)\s*-?\s*(months?|mos?|years?|yrs?)\b/g)) {
    tags.add(`age-${m[2].startsWith("y") ? Number(m[1]) * 12 : Number(m[1])}m`);
  }
  for (const m of t.matchAll(/\bq([1-4])(?:\s*['’]?\s*(\d{2}|\d{4}))?\b/g)) tags.add(`q${m[1]}${m[2] ? `-${m[2].slice(-2)}` : ""}`);
  return tags;
}

/** Both quotes name a period and they share none: the values describe different periods. */
export function differentPeriods(a: string, b: string): boolean {
  const ta = periodTags(a);
  const tb = periodTags(b);
  return ta.size > 0 && tb.size > 0 && ![...ta].some((x) => tb.has(x));
}
