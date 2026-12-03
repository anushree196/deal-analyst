// Real-service checks. Run with `pnpm test:live` after filling in .env.local.
import { loadEnvConfig } from "@next/env";
import { describe, expect, it } from "vitest";

const LIVE = process.env.LIVE === "1";
if (LIVE) loadEnvConfig(process.cwd());

describe.skipIf(!LIVE)("live services", () => {
  it("health checks pass", async () => {
    const { runHealthChecks } = await import("@/lib/health");
    const r = await runHealthChecks(15_000);
    console.log(JSON.stringify(r, null, 2));
    expect(r.ok).toBe(true);
  });

  it("Gemini generates and Groq generates", async () => {
    const { generate } = await import("@/lib/llm");
    const g = await generate({ prompt: "Reply with the single word: pong", tier: "lite", fallback: false });
    expect(g.text.toLowerCase()).toContain("pong");
    const q = await generate({ prompt: "Reply with the single word: pong", provider: "groq" });
    expect(q.text.toLowerCase()).toContain("pong");
  });

  it("Gemini embeddings have the configured size", async () => {
    const { embed } = await import("@/lib/llm");
    const [v] = await embed(["hello"], "query");
    expect(v.length).toBe(Number(process.env.EMBED_DIM ?? 768));
  });
});
