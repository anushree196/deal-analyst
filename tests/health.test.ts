import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/health/route";
import { json, mockFetch, setupEnv } from "./helpers";

beforeEach(() => {
  setupEnv();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const allOk: Parameters<typeof mockFetch>[0] = [
  ["generativelanguage", () => json({ name: "models/gemini-test-flash" })],
  ["api.groq.com", () => json({ id: "openai/gpt-oss-120b" })],
  ["api.tavily.com/usage", () => json({ key: { usage: 0 }, account: { current_plan: "Researcher", plan_usage: 3, plan_limit: 1000 } })],
  ["/auth/v1/health", () => json({ name: "GoTrue" })],
  ["/rest/v1/", () => json({})],
];

describe("/api/health", () => {
  it("is 200 when all required services respond (Firecrawl optional)", async () => {
    mockFetch(allOk);
    const res = await GET();
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.checks.gemini.ok).toBe(true);
    expect(body.checks.tavily.detail).toContain("3 of 1000");
    expect(body.checks.firecrawl).toMatchObject({ ok: false, optional: true });
    expect(JSON.stringify(body)).not.toContain("g-key"); // never leaks keys
  });

  it("is 503 and names the failing service", async () => {
    mockFetch([["generativelanguage", () => json({ error: { message: "API key not valid" } }, 400)], ...allOk.slice(1)]);
    const res = await GET();
    const body = await res.json();
    expect(res.status).toBe(503);
    expect(body.checks.gemini).toMatchObject({ ok: false });
    expect(body.checks.gemini.detail).toContain("API key not valid");
    expect(body.checks.groq.ok).toBe(true);
  });

  it("reports a missing key clearly", async () => {
    vi.stubEnv("TAVILY_API_KEY", "");
    mockFetch(allOk);
    const body = await (await GET()).json();
    expect(body.checks.tavily.detail).toContain("Missing environment variable TAVILY_API_KEY");
  });
});
