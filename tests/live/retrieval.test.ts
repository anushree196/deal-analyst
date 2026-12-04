// Done-when for session 1.2: hand-inserted chunks come back from hybrid search, reranked.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cleanup, LIVE, makeUser, type TestUser } from "./setup";

describe.skipIf(!LIVE)("hybrid search + rerank (live)", () => {
  let u: TestUser;
  let teamId = "", dealId = "", otherDealId = "";

  beforeAll(async () => {
    const { insertChunks } = await import("@/lib/indexing");
    u = await makeUser("retrieval");
    teamId = (await u.client.rpc("create_team", { team_name: "Retrieval test" })).data as string;
    const deal = await u.client.from("deals").insert({ team_id: teamId, company_name: "Kestrel Logistics" }).select("id").single();
    const other = await u.client.from("deals").insert({ team_id: teamId, company_name: "Other Co" }).select("id").single();
    dealId = deal.data!.id;
    otherDealId = other.data!.id;
    const doc = async (kind: string, deal: string | null, title: string) =>
      (await u.client.from("documents").insert({ team_id: teamId, deal_id: deal, kind, title }).select("id").single()).data!.id as string;
    const deck = await doc("deck", dealId, "Kestrel deck");
    const web = await doc("web_page", dealId, "TechCrunch article");
    const memo = await doc("past_memo", null, "Past memo: Ferrylane");
    const otherDeck = await doc("deck", otherDealId, "Other deck");

    const base = { teamId };
    await insertChunks(u.client, [
      { ...base, documentId: deck, dealId, kind: "deck", slideNumber: 1, section: "Cover", text: "Kestrel Logistics: AI route planning for mid-size freight carriers in India." },
      { ...base, documentId: deck, dealId, kind: "deck", slideNumber: 4, section: "Traction", text: "ARR reached $1.2M in Q3 2026, up from $300k a year earlier — 4x year-over-year growth. 38 paying carriers." },
      { ...base, documentId: deck, dealId, kind: "deck", slideNumber: 6, section: "Team", text: "CEO ran operations at a 2,000-truck fleet for 8 years. CTO built routing systems at a delivery startup." },
      { ...base, documentId: deck, dealId, kind: "deck", slideNumber: 8, section: "Market", text: "Indian road freight market is $150B; we target 40,000 mid-size carriers." },
      { ...base, documentId: deck, dealId, kind: "deck", slideNumber: 10, section: "Ask", text: "Raising $800k seed to expand sales to three new states." },
      { ...base, documentId: web, dealId, kind: "web_page", text: "Kestrel Logistics says revenue quadrupled last year as carriers adopted its routing software.", metadata: { title: "TechCrunch", url: "https://example.com/kestrel" } },
      { ...base, documentId: memo, dealId: null, kind: "past_memo", text: "We passed on Ferrylane (freight marketplace) because revenue growth stalled at 1.3x and churn was high." },
      { ...base, documentId: otherDeck, dealId: otherDealId, kind: "deck", slideNumber: 3, text: "Other Co revenue grew 10x to $5M ARR." },
    ]);
  });

  afterAll(async () => {
    await cleanup([teamId].filter(Boolean));
  });

  it("finds revenue growth evidence, reranked, scoped to the deal + fund memory", async () => {
    const { searchEvidence } = await import("@/lib/retrieval");
    const res = await searchEvidence(u.client, { teamId, dealId, query: "How fast is revenue growing?", topN: 4 });
    console.log(res.passages.map((p) => `${p.rerankScore ?? "-"} | ${p.kind} ${p.slideNumber ?? ""} | ${p.text.slice(0, 60)}`).join("\n"));
    expect(res.reranked).toBe(true);
    expect(res.passages[0].text).toMatch(/ARR reached \$1\.2M|quadrupled/);
    expect(res.passages.every((p) => p.dealId === dealId || p.dealId === null)).toBe(true);
    expect(res.passages.some((p) => p.text.startsWith("Other Co"))).toBe(false);
    // Scores are non-increasing after rerank.
    const s = res.passages.map((p) => p.rerankScore!);
    expect([...s].sort((x, y) => y - x)).toEqual(s);
  });

  it("keyword side catches exact numbers; kind filter works", async () => {
    const { hybridSearch } = await import("@/lib/retrieval");
    const hits = await hybridSearch(u.client, { teamId, dealId, query: "$800k seed", kinds: ["deck"] });
    expect(hits[0].slideNumber).toBe(10);
    expect(hits[0].ftsRank).toBe(1);
    expect(hits.every((h) => h.kind === "deck")).toBe(true);
  });

  it("fund memory can be searched on its own (past deals)", async () => {
    const { hybridSearch } = await import("@/lib/retrieval");
    const hits = await hybridSearch(u.client, { teamId, query: "freight company we passed on", kinds: ["past_memo"] });
    expect(hits).toHaveLength(1);
    expect(hits[0].text).toContain("Ferrylane");
  });
});
