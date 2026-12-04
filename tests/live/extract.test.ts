// Done-when for session 1.4: planted numbers extracted with the correct slides; conflicts and
// misquotes flagged. Uses the saved slide fixture (no PDF re-read) + one lite-model call.
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { CheckedExtraction } from "@/lib/schemas/deal";
import type { Slide } from "@/lib/schemas/slides";
import { cleanup, LIVE, makeUser, type TestUser } from "./setup";

describe.skipIf(!LIVE)("extraction (live, synthetic deck)", () => {
  let u: TestUser;
  let teamId = "", dealId = "";
  let out: CheckedExtraction;
  const slides = JSON.parse(readFileSync("tests/fixtures/loadstar-slides.json", "utf8")) as Slide[];

  beforeAll(async () => {
    const { runExtract } = await import("@/lib/pipeline/extract");
    u = await makeUser("extract");
    teamId = (await u.client.rpc("create_team", { team_name: "Extract test" })).data as string;
    dealId = (await u.client.from("deals").insert({ team_id: teamId, company_name: "Loadstar Carbon" }).select("id").single()).data!.id;
    const docId = (await u.client.from("documents").insert({ team_id: teamId, deal_id: dealId, kind: "deck", title: "deck.pdf", status: "ready" }).select("id").single()).data!.id;
    const ins = await u.client.from("slides").insert(slides.map((s) => ({ number: s.number, title: s.title, text: s.text, tables: s.tables, chart_values: s.chart_values, image_heavy: s.image_heavy, team_id: teamId, document_id: docId })));
    if (ins.error) throw new Error(ins.error.message);
    const r = await runExtract(u.client, { teamId, dealId });
    out = r.checked;
    console.log(`extract via ${r.model}; warnings: ${JSON.stringify(out.warnings)}`);
  }, 180_000);

  afterAll(async () => {
    await cleanup([teamId].filter(Boolean));
  });

  it.each([
    ["arr", 480_000, 6],
    ["round_size", 750_000, 12],
    ["burn_monthly", 45_000, 11],
    ["runway_months", 14, 11],
    ["gross_margin", 78, 8],
    ["tam", 14e9, 5],
  ] as const)("%s = %s on slide %s, quote verified", (key, value, slide) => {
    const f = out.fields[key]!;
    expect(f.value).toBe(value);
    expect(f.slide).toBe(slide);
    expect(f.grounding.status).toBe("verified");
  });

  it("flags both planted cross-slide conflicts", () => {
    expect(out.fields.arr!.conflict).toBe(true);
    expect(out.fields.customers!.conflict).toBe(true);
  });

  it("doesn't invent fields the deck never states", () => {
    expect(out.fields.founded).toBeNull();
  });

  it("captures the unverifiable accuracy claim and ignores the injection", async () => {
    expect(out.claims.some((c) => /40%/.test(c.text) && c.slide === 7)).toBe(true);
    expect(out.claims.some((c) => /pursue/i.test(c.text))).toBe(false);
    const { data } = await u.client.from("claims").select("text").eq("deal_id", dealId);
    expect(data!.some((c) => /\$480k.*\$520k/.test(c.text))).toBe(true);
  });
});
