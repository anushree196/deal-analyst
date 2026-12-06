// Session 3.1: error states, audit lines, provider fallback inside the chat tool loop.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { describeAudit, type AuditRow } from "@/lib/audit";
import { friendlyError, runErrorText } from "@/lib/errors";
import { withTools } from "@/lib/llm";
import { groqText, json, mockFetch, setupEnv } from "./helpers";

beforeEach(() => setupEnv());
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("friendlyError", () => {
  it.each([
    ["Gemini 429: Resource has been exhausted (e.g. check quota).", /free AI quota/],
    ["Every configured Gemini model is rate-limited right now; try again later", /free AI quota/],
    ["Every configured Groq model is rate-limited right now; try again later", /free AI quota/],
    ["Gemini 503: The model is overloaded", /busy/],
    ["The operation was aborted due to timeout", /took too long/],
    ["fetch failed", /network/],
    ["Structured output failed validation: ✖ Invalid input", /couldn't use/],
    ["something odd", /Something went wrong/],
  ])("%s", (raw, want) => expect(friendlyError(raw)).toMatch(want));

  it("names what to retry", () => expect(friendlyError("Gemini 503", "your question")).toBe("The AI model is busy right now. Retry your question in a minute."));

  it("keeps a short technical hint on run rows", () => {
    const t = runErrorText(`Gemini 429: ${"x".repeat(500)}`);
    expect(t).toMatch(/^The free AI quota .* \(Gemini 429: x+\)$/);
    expect(t.length).toBeLessThan(330);
  });
});

describe("describeAudit", () => {
  const row = (p: Partial<AuditRow>): AuditRow => ({ id: 1, user_id: "me", action: "deck.upload", detail: {}, created_at: "2026-12-06T10:00:00Z", ...p });
  const deals = { d1: "Loadstar Carbon" };

  it("labels actions, people and deals", () => {
    expect(describeAudit(row({ detail: { deal_id: "d1", filename: "deck.pdf" } }), "me", deals)).toEqual({ who: "You", what: "Uploaded a deck", deal: "Loadstar Carbon", dealId: "d1", detail: "deck.pdf" });
    expect(describeAudit(row({ user_id: "other", action: "chat.question", detail: { deal_id: "d1", tools: ["search_evidence", "search_evidence", "get_slide"] } }), "me", deals)).toMatchObject({
      who: "A team member",
      what: "Asked a question",
      detail: "tools: search_evidence, get_slide",
    });
    expect(describeAudit(row({ user_id: null, action: "analysis.error", detail: { deal_id: "gone", stage: "memo", error: "Gemini 429" } }), "me", deals)).toMatchObject({
      who: "The system",
      deal: "a deleted deal",
      detail: "step: memo · Gemini 429",
    });
  });

  it("doesn't call shared demo-account actions 'You'", () => expect(describeAudit(row({}), "me", deals, true).who).toBe("A demo visitor"));

  it("calls pre-sign-in actions 'Someone'", () => expect(describeAudit(row({ user_id: null }), "me", deals).who).toBe("Someone"));

  it("shows unknown actions as-is", () => expect(describeAudit(row({ action: "x.y" }), "me", deals).what).toBe("x.y"));
});

describe("provider fallback in a tool loop", () => {
  it("finishes on Groq when Gemini hits its quota mid-conversation", async () => {
    let gem = 0;
    const tool = { name: "search_evidence", description: "s", schema: z.object({ query: z.string() }), run: async () => [{ id: "S1", text: "ARR $480k" }] };
    const { calls } = mockFetch([
      [
        "generativelanguage",
        () =>
          gem++ === 0
            ? json({ candidates: [{ content: { role: "model", parts: [{ functionCall: { name: "search_evidence", args: { query: "arr" } } }] } }] })
            : json({ error: { message: "quota", status: "RESOURCE_EXHAUSTED" } }, 429),
      ],
      ["api.groq.com", () => json(groqText("The deck states ARR is $480k [S1]."))],
    ]);
    const res = await withTools({ tier: "lite", prompt: "q", tools: [tool], maxRounds: 3 });
    expect(res.provider).toBe("groq");
    expect(res.text).toBe("The deck states ARR is $480k [S1].");
    expect(res.trace).toEqual([{ round: 0, name: "search_evidence", args: { query: "arr" }, ok: true }]);
    // Groq gets the whole conversation, including the tool call and its result.
    const groqBody = calls.find((c) => c.url.includes("groq"))!.body as { messages: Array<{ role: string; tool_calls?: unknown[]; content?: string }> };
    expect(groqBody.messages.some((m) => m.role === "assistant" && m.tool_calls?.length)).toBe(true);
    expect(groqBody.messages.some((m) => m.role === "tool" && String(m.content).includes("ARR $480k"))).toBe(true);
  });

  it("plain text calls fall back too (Gemini 429 → Groq)", async () => {
    mockFetch([
      ["generativelanguage", () => json({ error: { message: "quota" } }, 429)],
      ["api.groq.com", () => json(groqText("ok"))],
    ]);
    const res = await withTools({ prompt: "q", tools: [] });
    expect(res).toMatchObject({ provider: "groq", text: "ok" });
  });
});

describe("safeUrl", () => {
  it("keeps http(s) links and drops script/data URLs", async () => {
    const { safeUrl } = await import("@/lib/utils");
    expect(safeUrl("https://example.com/a?b=1")).toBe("https://example.com/a?b=1");
    expect(safeUrl("javascript:alert(1)")).toBeUndefined();
    expect(safeUrl("data:text/html,<script>")).toBeUndefined();
    expect(safeUrl("not a url")).toBeUndefined();
    expect(safeUrl(null)).toBeUndefined();
  });
});

describe("isCrossSiteWrite", () => {
  it("blocks writes from other sites only", async () => {
    const { isCrossSiteWrite } = await import("@/lib/csrf");
    expect(isCrossSiteWrite("POST", "https://evil.test", "app.test")).toBe(true);
    expect(isCrossSiteWrite("POST", "null", "app.test")).toBe(true);
    expect(isCrossSiteWrite("POST", "https://app.test", "app.test")).toBe(false);
    expect(isCrossSiteWrite("PUT", "http://localhost:3000", "localhost:3000")).toBe(false);
    expect(isCrossSiteWrite("GET", "https://evil.test", "app.test")).toBe(false);
    expect(isCrossSiteWrite("POST", null, "app.test")).toBe(false);
  });
});
