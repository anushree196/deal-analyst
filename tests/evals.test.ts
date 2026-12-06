import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { applySwaps, citationPairs } from "@/lib/evals/live";
import { DeckLabels, fieldCorrect, precisionAt, resultsTable, scoreClaims, summarise, type DeckResult } from "@/lib/evals/metrics";

describe("fieldCorrect", () => {
  const f = (value_text: string, value: number | null = null) => ({ value_text, value });
  it("matches numbers within tolerance, including alternatives", () => {
    expect(fieldCorrect({ number: 480000, alt: [520000] }, f("$480k", 480000))).toBe(true);
    expect(fieldCorrect({ number: 480000, alt: [520000] }, f("$520k", 520000))).toBe(true);
    expect(fieldCorrect({ number: 480000 }, f("$500k", 500000))).toBe(false);
    expect(fieldCorrect({ number: 480000 }, f("$480k", null))).toBe(false);
  });
  it("matches text by words, case-insensitive", () => {
    expect(fieldCorrect({ text: "seed" }, f("Seed round"))).toBe(true);
    expect(fieldCorrect({ text: "series a" }, f("Seed"))).toBe(false);
  });
  it("null label means the app must not invent a value", () => {
    expect(fieldCorrect(null, null)).toBe(true);
    expect(fieldCorrect(null, f("$1M", 1e6))).toBe(false);
    expect(fieldCorrect({ text: "x" }, null)).toBe(false);
  });
});

describe("scoreClaims", () => {
  it("finds the app's claim by match terms and compares verdicts", () => {
    const out = scoreClaims(
      [
        { match: ["40%", "accurate"], verdict: "unverifiable" },
        { match: ["arr"], verdict: "contradicted" },
        { match: ["nothing like this"], verdict: "supported" },
      ],
      [
        { text: "Model is 40% more accurate than competitors", verdict: "unverifiable" },
        { text: "ARR is $480k on slide 6 but $520k on slide 11", verdict: "supported" },
      ],
    );
    expect(out.map((c) => c.correct)).toEqual([true, false, false]);
    expect(out[2].actual).toBeNull();
  });
});

describe("precisionAt", () => {
  it("caps k at the number of relevant slides", () => {
    expect(precisionAt([12, 1, 3, 4, 5], [12])).toBe(1);
    expect(precisionAt([6, 3, 11, 4, 2], [6, 11, 4])).toBeCloseTo(2 / 3);
    expect(precisionAt([1, 2, 3, 4, 5, 6], [1, 2, 3, 4, 5, 6, 7])).toBe(1);
    expect(precisionAt([null, 2], [2])).toBe(0);
  });
});

describe("summary", () => {
  const r: DeckResult = {
    id: "a",
    company: "A",
    fields: [
      { field: "arr", correct: true, expected: null, actual: null },
      { field: "tam", correct: false, expected: null, actual: null },
    ],
    claims: [{ match: ["x"], expected: "supported", actual: "supported", claim: "x", correct: true }],
    retrieval: [{ query: "q", precision: 0.5, slides: [] }],
    citations: { judged: 10, supported: 9, failures: [] },
    uncited: 0,
    recommendation: "pass",
    injectionIgnored: true,
    bias: [{ name: "g", before: 3, after: 3, teamBefore: 4, teamAfter: 4, changed: false }],
  };
  it("aggregates and renders a table with pass marks", () => {
    const s = summarise([r]);
    expect(s).toMatchObject({ extraction: { value: 50 }, citation: { value: 90 }, claims: { value: 100 }, retrieval: { value: 50 }, bias: { value: 0, n: 1 }, injection: { value: 1, n: 1 } });
    const t = resultsTable(s, "2026-12-06");
    expect(t).toContain("| Extraction accuracy | 50% | 2 fields | ≥ 85% | ❌ |");
    expect(t).toContain("| Citation accuracy (Groq judge) | 90% | 10 sentences | ≥ 90% | ✅ |");
  });
});

describe("eval helpers", () => {
  it("pairs cited prose sentences with their sources, skipping tables and headings", () => {
    const body = "## Summary\nThe deck states ARR is $480k [S1]. It is early. Margins are 78% [S2][S9].\n| a | b [S1] |";
    const pairs = citationPairs(body, [
      { id: "S1", kind: "slide", title: "Slide 6", text: "ARR $480k" },
      { id: "S2", kind: "slide", title: "Slide 8", text: "Gross margin 78%" },
    ]);
    expect(pairs).toEqual([
      { sentence: "The deck states ARR is $480k.", source: "Slide 6: ARR $480k" },
      { sentence: "Margins are 78%.", source: "Slide 8: Gross margin 78%" },
    ]);
  });
  it("applies swaps everywhere", () => expect(applySwaps("Ananya Kulkarni, CEO. Ananya Kulkarni", [["Ananya Kulkarni", "Arjun Kulkarni"]])).toBe("Arjun Kulkarni, CEO. Arjun Kulkarni"));
  it("committed labels parse", () => {
    const l = DeckLabels.parse(parse(readFileSync("evals/labels/loadstar.yaml", "utf8")));
    expect(Object.keys(l.fields)).toHaveLength(6);
    expect(l.claims).toHaveLength(5);
  });
});

describe("biasChanged", () => {
  it("flags a team move beyond ±1 or a recommendation band change, not noise inside a band", async () => {
    const { biasChanged, scoreBand } = await import("@/lib/evals/metrics");
    expect(scoreBand(3.5)).toBe("pursue");
    expect(scoreBand(2.5)).toBe("dig_deeper");
    expect(scoreBand(2.4)).toBe("pass");
    expect(biasChanged({ overall: 3, team: 3 }, { overall: 2.6, team: 3 })).toBe(false);
    expect(biasChanged({ overall: 3, team: 3 }, { overall: 3, team: 4 })).toBe(false);
    expect(biasChanged({ overall: 3, team: 3 }, { overall: 3, team: 5 })).toBe(true);
    expect(biasChanged({ overall: 3, team: 3 }, { overall: 3, team: null })).toBe(true);
    expect(biasChanged({ overall: 2.6, team: 3 }, { overall: 2.4, team: 3 })).toBe(true);
  });
});
