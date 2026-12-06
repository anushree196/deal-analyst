// Error states (PLAN.md 3.1): turn provider/database failures into short messages a user can act
// on. The raw message is kept (truncated) for the audit log and server logs.

// "{it}" is replaced by what to retry ("this step", "your question").
const RULES: Array<[RegExp, string]> = [
  [/\b429\b|quota|rate.?limit|RESOURCE_EXHAUSTED|over its free daily/i, "The free AI quota is used up for now. Retry {it} later (daily limits reset at midnight US Pacific time)."],
  [/\b50[234]\b|overloaded|high demand|UNAVAILABLE/i, "The AI model is busy right now. Retry {it} in a minute."],
  [/timed? ?out|timeout|ETIMEDOUT|aborted/i, "That took too long. Retry {it}; it usually works the second time."],
  [/fetch failed|ECONNRESET|ENOTFOUND|network/i, "A network call failed. Retry {it}."],
  [/password|encrypted|could not (read|parse) (the )?pdf|invalid pdf/i, "The deck file couldn't be read. Upload an unlocked PDF or PPTX."],
  [/failed validation|JSON/i, "The AI returned an answer we couldn't use. Retry {it}."],
];

/** User-facing message for a failure. Pure. */
export function friendlyError(raw: string, it = "this step"): string {
  for (const [re, msg] of RULES) if (re.test(raw)) return msg.replaceAll("{it}", it);
  return `Something went wrong. Retry ${it}; if it keeps failing, try again later.`;
}

/** Stored on the run row: the friendly message plus a short technical hint. */
export function runErrorText(raw: string): string {
  const hint = raw.replace(/\s+/g, " ").trim().slice(0, 160);
  return `${friendlyError(raw)} (${hint})`;
}
