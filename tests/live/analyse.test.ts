// Done-when for session 2.3: the same deck under two theses gets different fit and overall
// scores, with reasons. Uses the seeded demo deal (Loadstar Carbon); ~20 Flash-Lite calls.
import { beforeAll, describe, expect, it } from "vitest";
import type { Thesis } from "@/lib/schemas/thesis";
import { adminClient, LIVE } from "./setup";

const DEAL = "0a25df01-dff0-4516-950d-0c1bcfcd4ccf";

const climateIndia: Thesis = {
  fund_name: "Monsoon Climate Fund",
  focus: "Seed-stage B2B climate and logistics software in India",
  stages: ["seed"],
  sectors: ["Climate software", "Logistics software"],
  geographies: ["India"],
  cheque_min_usd: 300000,
  cheque_max_usd: 1000000,
  must_haves: ["B2B software sold to companies", "Operates in India", "Climate or emissions angle"],
  nice_to_haves: ["Proprietary data from operations"],
  red_flags: ["Consumer product", "Hardware-heavy model"],
  weights: { team: 0.2, market: 0.2, product: 0.2, traction: 0.2, thesis_fit: 0.2 },
};

const usFintech: Thesis = {
  fund_name: "Main Street Fintech",
  focus: "Series A consumer fintech apps in the United States",
  stages: ["Series A"],
  sectors: ["Consumer fintech"],
  geographies: ["United States"],
  cheque_min_usd: 3000000,
  cheque_max_usd: 8000000,
  must_haves: ["Consumer financial product", "US customers", "At least $2M ARR"],
  nice_to_haves: ["Banking licence"],
  red_flags: ["Enterprise software sales cycles", "Outside the United States"],
  weights: { team: 0.1, market: 0.1, product: 0.1, traction: 0.6, thesis_fit: 0.1 },
};

describe.skipIf(!LIVE)("thesis-weighted scoring (live, Loadstar Carbon)", () => {
  let a: Awaited<ReturnType<typeof import("@/lib/pipeline/analyse").analyse>>;
  let b: typeof a;

  beforeAll(async () => {
    const { analyse, loadAnalyseInputs } = await import("@/lib/pipeline/analyse");
    const db = adminClient();
    const { data } = await db.from("deals").select("team_id").eq("id", DEAL).single();
    const base = { teamId: data!.team_id as string, dealId: DEAL };
    [a, b] = await Promise.all([analyse(db, await loadAnalyseInputs(db, base, climateIndia)), analyse(db, await loadAnalyseInputs(db, base, usFintech))]);
  }, 240_000);

  it("fit and overall differ, with reasons", () => {
    const fit = (r: typeof a) => r.results.find((x) => x.dimension === "thesis_fit")!;
    console.log("climate fit", fit(a).score, fit(a).summary, "\nfintech fit", fit(b).score, fit(b).summary);
    console.log("overall", a.overall.overall, b.overall.overall);
    expect(fit(a).score).not.toBeNull();
    expect(fit(b).score).not.toBeNull();
    expect(fit(a).score!).toBeGreaterThanOrEqual(fit(b).score! + 2);
    expect(fit(b).score!).toBeLessThanOrEqual(2);
    expect(a.overall.overall).not.toBe(b.overall.overall);
    expect(a.overall.weights.traction).toBe(0.2);
    expect(b.overall.weights.traction).toBe(0.6);
    // Reasons: cited summary and per-criterion notes for each thesis.
    for (const r of [a, b]) {
      expect(fit(r).summary).toMatch(/\[S\d+\]/);
      expect(fit(r).detail.criteria!.length).toBeGreaterThanOrEqual(5);
    }
    expect(fit(b).detail.criteria!.some((c) => c.type === "red_flag" && c.status === "yes")).toBe(true); // outside the US
  });

  it("team text follows the bias rules", async () => {
    const { biasViolations } = await import("@/lib/pipeline/analyse");
    for (const r of [a, b]) {
      const team = r.results.find((x) => x.dimension === "team")!;
      expect(biasViolations([team.summary, ...team.detail.strengths, ...team.detail.gaps].join(" "))).toEqual([]);
    }
  });
});
