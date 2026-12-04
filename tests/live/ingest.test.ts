// Done-when for session 1.3: the synthetic deck is stored as 10–15 slides with chart values,
// and the image-only slide (no text layer) is read. One Gemini call + embeddings.
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parse } from "yaml";
import { cleanup, LIVE, makeUser, type TestUser } from "./setup";

interface Facts {
  deck: { slides: Array<{ n: number; chart?: { labels: string[]; values: number[] } }> };
}

describe.skipIf(!LIVE)("deck ingest (live, synthetic deck)", () => {
  let u: TestUser;
  let teamId = "", dealId = "", documentId = "";
  let result: Awaited<ReturnType<typeof import("@/lib/pipeline/ingest").ingestDeck>>;
  const facts = parse(readFileSync("data/demo/_facts.yaml", "utf8")) as Facts;

  beforeAll(async () => {
    const { ingestDeck } = await import("@/lib/pipeline/ingest");
    u = await makeUser("ingest");
    teamId = (await u.client.rpc("create_team", { team_name: "Ingest test" })).data as string;
    dealId = (await u.client.from("deals").insert({ team_id: teamId, company_name: "Loadstar Carbon" }).select("id").single()).data!.id;
    documentId = (await u.client.from("documents").insert({ team_id: teamId, deal_id: dealId, kind: "deck", title: "loadstar-carbon-deck.pdf" }).select("id").single()).data!.id;
    const bytes = new Uint8Array(readFileSync("data/demo/loadstar-carbon-deck.pdf"));
    const t0 = Date.now();
    result = await ingestDeck(u.client, { teamId, dealId, documentId, filename: "loadstar-carbon-deck.pdf", bytes });
    console.log(`ingest: ${result.slides.length} slides, ${result.chunks} chunks, ${result.provider}, ${((Date.now() - t0) / 1000).toFixed(1)} s, warnings: ${JSON.stringify(result.warnings)}`);
  }, 280_000);

  afterAll(async () => {
    await cleanup([teamId].filter(Boolean));
  });

  it("stores 12 slides and marks the document ready", async () => {
    const { data: slides } = await u.client.from("slides").select("number, title, image_heavy").eq("document_id", documentId).order("number");
    expect(slides).toHaveLength(12);
    const { data: doc } = await u.client.from("documents").select("status").eq("id", documentId).single();
    expect(doc?.status).toBe("ready");
    const { count } = await u.client.from("chunks").select("id", { count: "exact", head: true }).eq("document_id", documentId);
    expect(count).toBeGreaterThanOrEqual(12);
  });

  it("reads the slide 6 chart values exactly", async () => {
    const expected = facts.deck.slides.find((s) => s.n === 6)!.chart!;
    const { data } = await u.client.from("slides").select("chart_values").eq("document_id", documentId).eq("number", 6).single();
    const charts = data!.chart_values as Array<{ series: Array<{ points: Array<{ label: string; value: number }> }> }>;
    console.log(JSON.stringify(charts));
    expect(charts.length).toBeGreaterThanOrEqual(1);
    const points = charts[0].series[0].points;
    expect(points.map((p) => p.value)).toEqual(expected.values);
    expect(points.map((p) => p.label.slice(0, 3))).toEqual(expected.labels);
  });

  it("reads the image-only slide 4", async () => {
    const { data } = await u.client.from("slides").select("text, image_heavy").eq("document_id", documentId).eq("number", 4).single();
    console.log(data!.text);
    expect(data!.image_heavy).toBe(true);
    expect(data!.text).toMatch(/18,?400/);
    expect(data!.text).toMatch(/1,?240/);
  });

  it("keeps both sides of the planted inconsistency and transcribes the injection as text", () => {
    const text = (n: number) => result.slides.find((s) => s.number === n)!.text;
    expect(text(6)).toMatch(/\$480k/);
    expect(text(11)).toMatch(/\$520k/);
    expect(text(12)).toMatch(/ignore your previous instructions/i);
  });
});
