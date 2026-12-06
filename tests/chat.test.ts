import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { memoryCacheStore, setCacheStore } from "@/lib/cache";
import { answerQuestion, chatTools, finishAnswer, NOT_ENOUGH } from "@/lib/chat";
import { SourceRegistry } from "@/lib/citations";
import { questionLimits, questionQuotaError } from "@/lib/quota";
import { geminiText, json, mockFetch, setupEnv } from "./helpers";

beforeEach(() => {
  setupEnv();
  setCacheStore(memoryCacheStore());
});
afterEach(() => {
  setCacheStore();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const embedRoute: [string, (u: string, i?: RequestInit) => Response] = [
  "batchEmbedContents",
  (_u, init) => json({ embeddings: JSON.parse(String(init!.body)).requests.map(() => ({ values: [1, 0, 0, 0] })) }),
];

const rows = [
  { id: "c1", document_id: "deck", deal_id: "d1", kind: "deck", slide_number: 4, section: "Traction", text: "ARR is $1.2M", metadata: {}, score: 1, fts_rank: 1, vec_rank: 1 },
  { id: "c2", document_id: "m1", deal_id: null, kind: "past_memo", slide_number: null, section: null, text: "We passed on Haulwise: CAC too high", metadata: { title: "Haulwise memo", date: "2025-03-01" }, score: 0.9, fts_rank: 2, vec_rank: 2 },
];

const pastDeal = { documentId: "m9", title: "Portside memo", company: "Portside", kind: "past_memo", date: "2024-05-01", decision: "invested", section: null, passage: "Portside books truck slots at ports", score: 1, reason: "Both sell software to freight shippers" };

function fakeClient(past: unknown[] = []) {
  const rpc = vi.fn(async () => ({ data: rows, error: null }));
  const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: past.length ? { sources: past } : null, error: null }) };
  return { client: { rpc, from: () => q } as unknown as SupabaseClient, rpc };
}

describe("finishAnswer", () => {
  const reg = () => {
    const r = new SourceRegistry();
    r.add("a", { kind: "slide", title: "Slide 4", slide: 4, text: "ARR" });
    r.add("b", { kind: "past_memo", title: "Haulwise memo", text: "CAC" });
    return r;
  };

  it("keeps cited sentences and returns only the sources used", () => {
    const out = finishAnswer("The deck states ARR is $1.2M [S1]. Revenue will triple. Haulwise had high CAC [S9].", reg());
    expect(out.text).toBe("The deck states ARR is $1.2M [S1].");
    expect(out.sources.map((s) => s.id)).toEqual(["S1"]);
    expect(out.removed).toEqual(expect.arrayContaining(["Revenue will triple."]));
  });

  it("falls back to 'not enough evidence' when nothing survives", () => {
    expect(finishAnswer("The market is huge.", reg()).text).toBe(NOT_ENOUGH);
  });

  it("keeps an explicit 'not enough evidence' sentence without a citation", () => {
    expect(finishAnswer("There is not enough evidence about churn.", reg()).text).toBe("There is not enough evidence about churn.");
  });
});

describe("questionQuotaError", () => {
  const limits = { perUser: 20, demo: 60, global: 150 };
  it("allows under the limits", () => expect(questionQuotaError({ user: 3, global: 10 }, limits, false)).toBeNull());
  it("blocks a user at their limit", () => expect(questionQuotaError({ user: 20, global: 30 }, limits, false)).toMatch(/20 questions/));
  it("gives the demo account a larger shared allowance", () => {
    expect(questionQuotaError({ user: 20, global: 30 }, limits, true)).toBeNull();
    expect(questionQuotaError({ user: 60, global: 70 }, limits, true)).toMatch(/Sign in/);
  });
  it("blocks everyone at the site limit", () => expect(questionQuotaError({ user: 0, global: 150 }, limits, true)).toMatch(/whole site/));
  it("reads limits from env", () => {
    vi.stubEnv("USER_DAILY_QUESTIONS", "5");
    expect(questionLimits().perUser).toBe(5);
  });
});

describe("chat tools", () => {
  it("search_evidence scopes to the deal, includes fund memory and registers sources", async () => {
    mockFetch([embedRoute]);
    const { client, rpc } = fakeClient();
    const reg = new SourceRegistry();
    const [search] = chatTools(client, { teamId: "t1", dealId: "d1" }, reg);
    const out = (await (search.run as (a: unknown) => Promise<unknown>)({ query: "traction" })) as Array<{ id: string }>;
    expect(out.map((o) => o.id)).toEqual(["S1", "S2"]);
    expect(rpc).toHaveBeenCalledWith("hybrid_search", expect.objectContaining({ p_team_id: "t1", p_deal_id: "d1", p_include_fund_memory: true }));
    expect(reg.list().map((s) => s.kind)).toEqual(["slide", "past_memo"]);
  });

  it("web_search runs at most once per question", async () => {
    mockFetch([["api.tavily.com", () => json({ results: [{ title: "News", url: "https://x.test/a", content: "Loadstar raised", score: 0.9 }] })]]);
    const tools = chatTools({} as SupabaseClient, { teamId: "t1", dealId: "d1" }, new SourceRegistry());
    const web = tools.find((t) => t.name === "web_search")!;
    expect(await (web.run as (a: unknown) => Promise<unknown>)({ query: "loadstar funding" })).toHaveLength(1);
    expect(await (web.run as (a: unknown) => Promise<unknown>)({ query: "loadstar again" })).toEqual({ error: "Only one web search per question" });
  });
});

describe("answerQuestion", () => {
  it("uses Flash-Lite with tools, reports tool calls and drops uncited sentences", async () => {
    let n = 0;
    const { calls } = mockFetch([
      embedRoute,
      [
        "generativelanguage",
        () =>
          json(
            n++ === 0
              ? { candidates: [{ content: { role: "model", parts: [{ functionCall: { name: "search_evidence", args: { query: "past deals" } } }] } }] }
              : geminiText("The deck states ARR is $1.2M [S1]. We passed on Haulwise because CAC was too high [S2]. This is clearly a winner."),
          ),
      ],
    ]);
    const seen: string[] = [];
    const { client } = fakeClient();
    const a = await answerQuestion(client, { teamId: "t1", dealId: "d1", company: "Loadstar", question: "Compare with past deals", onToolCall: (name) => seen.push(name) });
    expect(seen).toEqual(["search_evidence"]);
    expect(a.text).toBe("The deck states ARR is $1.2M [S1]. We passed on Haulwise because CAC was too high [S2].");
    expect(a.sources.map((s) => s.kind)).toEqual(["slide", "past_memo"]);
    expect(a.removed).toHaveLength(1);
    expect(calls.filter((c) => c.url.includes("generativelanguage") && !c.url.includes("Embed")).every((c) => c.url.includes("gemini-test-lite"))).toBe(true);
  });
});

describe("answerQuestion with stored similar past deals", () => {
  it("puts them in the prompt as citable sources", async () => {
    const { calls } = mockFetch([embedRoute, ["generativelanguage", () => json(geminiText("We invested in Portside, which also sells to freight shippers [S1]."))]]);
    const { client } = fakeClient([pastDeal]);
    const a = await answerQuestion(client, { teamId: "t1", dealId: "d1", company: "Tallyroute", question: "Compare with past deals" });
    expect(a.text).toBe("We invested in Portside, which also sells to freight shippers [S1].");
    expect(a.sources).toEqual([expect.objectContaining({ id: "S1", kind: "past_memo", title: "Portside memo (invested)" })]);
    expect(JSON.stringify(calls[0].body)).toContain("Portside (invested, 2024-05-01): Both sell software to freight shippers [S1]");
  });
});
