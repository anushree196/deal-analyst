import { existsSync, readdirSync, readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parse } from "yaml";
import { applySwaps, citationPairs, judgeCitations, setJudgeWait, swapHits } from "@/lib/evals/live";
import { groqText, json, mockFetch, setupEnv } from "./helpers";
import { DeckLabels, fieldCorrect, hasTerm, perDeckTable, precisionAt, resultsTable, scoreClaims, summarise, type DeckResult } from "@/lib/evals/metrics";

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

  it("matches whole terms, not pieces of words", () => {
    // Loadstar: "arr" used to match "carrier GPS feeds" and pick the wrong claim.
    const out = scoreClaims(
      [{ match: ["arr"], verdict: "contradicted" }, { match: ["3.1"], verdict: "supported" }],
      [
        { text: "It connects to carrier GPS feeds", verdict: "unverifiable" },
        { text: "ARR is $480k but $520k on slide 11", verdict: "contradicted" },
        { text: "Front raised a $3.1M seed", verdict: "supported" },
      ],
    );
    expect(out.map((c) => c.claim)).toEqual(["ARR is $480k but $520k on slide 11", "Front raised a $3.1M seed"]);
    expect(hasTerm("raised $13.1m", "3.1")).toBe(false);
    expect(hasTerm("a 10% commission", "10%")).toBe(true);
    expect(hasTerm("200m tweets a day", "200m")).toBe(true);
    expect(hasTerm("arrangement", "arr")).toBe(false);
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
  it("renders one row per deck", () => {
    expect(perDeckTable([r])).toContain("| A (a) | 1/2 | 1/1 | 9/10 | 0 | 50% | 0/1 | pass |");
    expect(perDeckTable([{ ...r, claims: [], retrieval: [], bias: [] }])).toContain("| A (a) | 1/2 | – | 9/10 | 0 | – | – | pass |");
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
  it("counts swap hits, so a swap that matches nothing is skipped instead of passing for free", () => {
    expect(swapHits("Joel Gascoigne, Co-Founder. Joel Gascoigne", [["Joel Gascoigne", "Joanna Gascoigne"], ["Leo", "Lea"]])).toBe(2);
    expect(swapHits("Team: Joel", [["Joel Gascoigne", "x"]])).toBe(0);
  });
  it("every label file parses and belongs to an approved deck in decks.yaml", () => {
    const decks = parse(readFileSync("evals/decks.yaml", "utf8")) as Array<{ id: string; status: string; file?: string }>;
    const files = readdirSync("evals/labels").filter((f) => f.endsWith(".yaml"));
    expect(files.length).toBeGreaterThanOrEqual(15);
    for (const f of files) {
      const l = DeckLabels.parse(parse(readFileSync(`evals/labels/${f}`, "utf8")));
      expect(`${l.id}.yaml`).toBe(f);
      const d = decks.find((x) => x.id === l.id);
      expect(d?.status, l.id).toBe("approved");
      expect(l.retrieval.length, l.id).toBeGreaterThanOrEqual(5);
      // Deck files are never committed: only our synthetic decks live in the repo.
      if (d?.file) expect(d.file.startsWith("data/demo/") && existsSync(d.file), l.id).toBe(true);
    }
  });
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

describe("readmeEvalBlock", () => {
  it("puts real and synthetic side by side and flags misses on real decks", async () => {
    const { readmeEvalBlock, summarise } = await import("@/lib/evals/metrics");
    const deck = (id: string, ok: boolean) => ({
      id, company: id, fields: [{ field: "arr", correct: ok, expected: null, actual: null }], claims: [{ match: ["x"], expected: "unverifiable", actual: ok ? "unverifiable" : null, claim: null, correct: ok }],
      retrieval: [{ query: "q", precision: 1, slides: [1] }], citations: { judged: 2, supported: 2, failures: [] }, uncited: 0, recommendation: "pass", injectionIgnored: null, bias: [],
    });
    const out = readmeEvalBlock(summarise([deck("a", false)]), summarise([deck("b", true)]), "2026-12-08", ["A"]);
    expect(out).toContain("| Metric | Real published decks (1) | Synthetic demo decks (1) | Target |");
    expect(out).toMatch(/Extraction accuracy \| 0% \(1 fields\) ❌ \| 100% \(1 fields\)/);
    expect(out).toContain("| Counterfactual bias (outcome changes) | not run | not run | 0 |");
    expect(out).toContain("Real decks scored: A.");
  });
});

describe("citation judge", () => {
  beforeEach(() => {
    setupEnv();
    setJudgeWait(async () => {});
  });
  afterEach(() => vi.unstubAllGlobals());

  it("stays on Groq through a rate limit instead of switching to another judge model", async () => {
    let groqCalls = 0;
    const { calls } = mockFetch([
      [
        "api.groq.com",
        () => {
          groqCalls++;
          if (groqCalls === 1) return json({ error: { message: "rate limited" } }, 429);
          return json(groqText(JSON.stringify({ results: [{ id: "C1", supported: true }, { id: "C2", supported: false }] })));
        },
      ],
      ["generativelanguage", () => json({ error: { message: "should not be called" } }, 500)],
    ]);
    const r = await judgeCitations([
      { sentence: "ARR is $480k [S1].", source: "ARR $480k" },
      { sentence: "Churn is 2% [S2].", source: "Team slide" },
    ]);
    expect(r).toEqual([true, false]);
    expect(calls.some((c) => c.url.includes("generativelanguage"))).toBe(false);
  });
});
