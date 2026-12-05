// Done-when for session 1.5: for one public deck, ≥ 10 relevant pages saved with URLs using
// ≤ 15 Tavily credits. Inputs are the fields from Buffer's public 2011 seed deck, entered by hand
// so the test spends no Gemini quota. Search and pages are cached for 7 days, so a re-run within
// a week costs 0 credits.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ResearchResult } from "@/lib/pipeline/research";
import { cleanup, LIVE, makeUser, type TestUser } from "./setup";

describe.skipIf(!LIVE)("web research (live, Buffer public seed deck)", () => {
  let u: TestUser;
  let teamId = "", dealId = "";
  let r: ResearchResult;

  beforeAll(async () => {
    const { runResearch } = await import("@/lib/pipeline/research");
    u = await makeUser("research");
    teamId = (await u.client.rpc("create_team", { team_name: "Research test" })).data as string;
    dealId = (await u.client.from("deals").insert({ team_id: teamId, company_name: "Buffer" }).select("id").single()).data!.id;
    const field = (value_text: string) => ({ value_text, value: null, slide: 1, quote: value_text, confidence: "high", other_mentions: [], conflict: false });
    const ins = await u.client.from("extractions").insert({
      deal_id: dealId,
      team_id: teamId,
      json: {
        fields: { one_liner: field("A smarter way to share on Twitter and Facebook"), sector: field("social media scheduling tool") },
        team: [{ name: "Joel Gascoigne" }, { name: "Leo Widrich" }],
        competitors: [{ name: "HootSuite" }, { name: "TweetDeck" }],
        claims: [],
        warnings: [],
      },
    });
    if (ins.error) throw new Error(ins.error.message);
    r = await runResearch(u.client, { teamId, dealId });
    // Credits come from Tavily's per-call `usage` field; its /usage endpoint lags by minutes.
    console.log(`research: ${r.pages.length} pages, spend ${JSON.stringify(r.spend)}`);
    for (const p of r.pages) console.log(`  [${p.topic}] ${p.title} — ${p.url}`);
  }, 240_000);

  afterAll(async () => {
    await cleanup([teamId].filter(Boolean));
  });

  it("saves at least 10 pages with URLs, across the topics", async () => {
    expect(r.pages.length).toBeGreaterThanOrEqual(10);
    const { data } = await u.client.from("documents").select("url, status").eq("deal_id", dealId).eq("kind", "web_page");
    expect(data!.length).toBe(r.pages.length);
    expect(data!.every((d) => d.url?.startsWith("http") && d.status === "ready")).toBe(true);
    expect(new Set(r.pages.map((p) => p.topic)).size).toBeGreaterThanOrEqual(3);
  });

  it("uses at most 15 Tavily credits", () => {
    expect(r.spend.tavily).toBeLessThanOrEqual(15);
  });

  it("pages are searchable evidence for the deal", async () => {
    const { count } = await u.client.from("chunks").select("id", { count: "exact", head: true }).eq("deal_id", dealId).eq("kind", "web_page");
    expect(count).toBeGreaterThanOrEqual(10);
  });
});
