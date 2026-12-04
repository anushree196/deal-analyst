import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { embed, generate, generateJSON, parseJSONText, withTools } from "@/lib/llm";
import { geminiText, groqText, json, mockFetch, setupEnv } from "./helpers";

beforeEach(() => {
  setupEnv();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("generate", () => {
  it("calls Gemini with the model from env and returns text", async () => {
    const { calls } = mockFetch([["generativelanguage", () => json(geminiText("hello"))]]);
    const res = await generate({ prompt: "hi", system: "be brief" });
    expect(res).toEqual({ text: "hello", provider: "gemini", model: "gemini-test-flash" });
    expect(calls[0].url).toContain("models/gemini-test-flash:generateContent");
    const body = calls[0].body as { systemInstruction: unknown; contents: unknown };
    expect(body.systemInstruction).toEqual({ parts: [{ text: "be brief" }] });
    expect(body.contents).toEqual([{ role: "user", parts: [{ text: "hi" }] }]);
  });

  it("uses the lite model for tier lite", async () => {
    const { calls } = mockFetch([["generativelanguage", () => json(geminiText("x"))]]);
    await generate({ prompt: "hi", tier: "lite" });
    expect(calls[0].url).toContain("gemini-test-lite");
  });

  it("falls back to Groq when Gemini keeps returning 429", async () => {
    const { calls } = mockFetch([
      ["generativelanguage", () => json({ error: { message: "quota" } }, 429)],
      ["api.groq.com", () => json(groqText("from groq"))],
    ]);
    const res = await generate({ prompt: "hi" });
    expect(res.provider).toBe("groq");
    expect(res.text).toBe("from groq");
    expect(calls.filter((c) => c.url.includes("generativelanguage"))).toHaveLength(4); // 1 + 3 retries
    expect((calls.at(-1)!.body as { model: string }).model).toBe("openai/gpt-oss-120b");
  });

  it("tries GEMINI_FALLBACK_MODEL before Groq, even for PDFs", async () => {
    vi.stubEnv("GEMINI_FALLBACK_MODEL", "gemini-test-alt");
    const { calls } = mockFetch([
      ["gemini-test-flash", () => json({ error: { message: "high demand" } }, 503)],
      ["gemini-test-alt", () => json(geminiText("from alt"))],
    ]);
    const res = await generate({ prompt: [{ inline: { mimeType: "application/pdf", data: "AAA" } }] });
    expect(res).toEqual({ text: "from alt", provider: "gemini", model: "gemini-test-alt" });
    expect(calls.some((c) => c.url.includes("groq"))).toBe(false);
  });

  it("walks a comma-separated fallback chain in order", async () => {
    vi.stubEnv("GEMINI_FALLBACK_MODEL", "gemini-alt-1, gemini-alt-2");
    const { calls } = mockFetch([
      ["gemini-test-flash", () => json({ error: { message: "busy" } }, 503)],
      ["gemini-alt-1", () => json({ error: { message: "busy" } }, 503)],
      ["gemini-alt-2", () => json(geminiText("third"))],
    ]);
    const res = await generate({ prompt: "hi" });
    expect(res.model).toBe("gemini-alt-2");
    expect(calls.some((c) => c.url.includes("groq"))).toBe(false);
  });

  it("skips a model whose daily quota is used up on later calls", async () => {
    vi.stubEnv("GEMINI_FALLBACK_MODEL", "gemini-test-alt");
    const quota = { error: { message: "quota", details: [{ retryDelay: "54000s" }] } };
    const { calls } = mockFetch([
      ["gemini-test-flash", () => json(quota, 429)],
      ["gemini-test-alt", () => json(geminiText("alt"))],
    ]);
    await generate({ prompt: "one" });
    await generate({ prompt: "two" });
    // Long retry delay → no retries, and the second call doesn't touch the exhausted model.
    expect(calls.filter((c) => c.url.includes("gemini-test-flash"))).toHaveLength(1);
    expect(calls.filter((c) => c.url.includes("gemini-test-alt"))).toHaveLength(2);
  });

  it("fallback: false uses only the tier's model", async () => {
    vi.stubEnv("GEMINI_FALLBACK_MODEL", "gemini-test-alt");
    mockFetch([["gemini-test-flash", () => json({ error: { message: "busy" } }, 503)]]);
    await expect(generate({ prompt: "hi", fallback: false })).rejects.toThrow("busy");
  });

  it("does not fall back for file inputs (Groq can't read PDFs)", async () => {
    mockFetch([["generativelanguage", () => json({ error: { message: "quota" } }, 429)]]);
    await expect(generate({ prompt: [{ inline: { mimeType: "application/pdf", data: "AAA" } }] })).rejects.toThrow("Gemini 429");
  });

  it("does not fall back on a 400", async () => {
    mockFetch([["generativelanguage", () => json({ error: { message: "bad request" } }, 400)]]);
    await expect(generate({ prompt: "hi" })).rejects.toThrow("bad request");
  });

  it("can target Groq directly", async () => {
    const { calls } = mockFetch([["api.groq.com", () => json(groqText("q"))]]);
    const res = await generate({ prompt: "hi", provider: "groq", system: "sys" });
    expect(res.provider).toBe("groq");
    expect((calls[0].body as { messages: unknown }).messages).toEqual([
      { role: "system", content: "sys" },
      { role: "user", content: "hi" },
    ]);
  });
});

describe("generateJSON", () => {
  const Schema = z.object({ company: z.string(), arr: z.number().nullable() });

  it("sends a JSON schema to Gemini and validates the reply", async () => {
    const { calls } = mockFetch([["generativelanguage", () => json(geminiText('{"company":"Acme","arr":12}'))]]);
    const res = await generateJSON({ prompt: "extract", schema: Schema });
    expect(res.data).toEqual({ company: "Acme", arr: 12 });
    const cfg = (calls[0].body as { generationConfig: Record<string, unknown> }).generationConfig;
    expect(cfg.responseMimeType).toBe("application/json");
    expect((cfg.responseJsonSchema as { properties: object }).properties).toHaveProperty("company");
    expect(cfg.responseJsonSchema).not.toHaveProperty("$schema");
  });

  it("repairs once when the reply fails validation", async () => {
    let n = 0;
    const { calls } = mockFetch([
      ["generativelanguage", () => json(geminiText(n++ === 0 ? '{"company":1}' : '{"company":"Acme","arr":null}'))],
    ]);
    const res = await generateJSON({ prompt: "extract", schema: Schema });
    expect(res.data).toEqual({ company: "Acme", arr: null });
    expect(calls).toHaveLength(2);
    expect(JSON.stringify(calls[1].body)).toContain("did not match the schema");
  });

  it("uses json_schema response_format on Groq", async () => {
    const { calls } = mockFetch([["api.groq.com", () => json(groqText('{"company":"A","arr":1}'))]]);
    await generateJSON({ prompt: "x", schema: Schema, provider: "groq", schemaName: "deal" });
    const rf = (calls[0].body as { response_format: { type: string; json_schema: { name: string } } }).response_format;
    expect(rf.type).toBe("json_schema");
    expect(rf.json_schema.name).toBe("deal");
  });
});

describe("parseJSONText", () => {
  it("handles fenced JSON", () => expect(parseJSONText('```json\n{"a":1}\n```')).toEqual({ a: 1 }));
  it("handles prose around JSON", () => expect(parseJSONText('Here: {"a":[1]} done')).toEqual({ a: [1] }));
});

describe("withTools", () => {
  const search = {
    name: "search_evidence",
    description: "search",
    schema: z.object({ query: z.string() }),
    run: vi.fn(async ({ query }: { query: string }) => ({ passages: [`about ${query}`] })),
  };

  it("runs tool calls and returns the final answer", async () => {
    let n = 0;
    const { calls } = mockFetch([
      [
        "generativelanguage",
        () =>
          json(
            n++ === 0
              ? { candidates: [{ content: { role: "model", parts: [{ functionCall: { name: "search_evidence", args: { query: "market" } }, thoughtSignature: "sig" }] } }] }
              : geminiText("Market is large [S1]"),
          ),
      ],
    ]);
    const res = await withTools({ prompt: "analyse", tools: [search] });
    expect(res.text).toBe("Market is large [S1]");
    expect(res.rounds).toBe(1);
    expect(res.trace).toEqual([{ round: 0, name: "search_evidence", args: { query: "market" }, ok: true }]);
    const second = calls[1].body as { contents: Array<{ role: string; parts: Array<Record<string, unknown>> }> };
    // Gemini's own turn (with thought signature) is replayed as-is, then the function response.
    expect(second.contents[1].parts[0].thoughtSignature).toBe("sig");
    expect(second.contents[2].parts[0]).toEqual({ functionResponse: { name: "search_evidence", response: { result: { passages: ["about market"] } } } });
  });

  it("stops after maxRounds and forces an answer without tools", async () => {
    const callTool = { candidates: [{ content: { role: "model", parts: [{ functionCall: { name: "search_evidence", args: { query: "again" } } }] } }] };
    const { calls } = mockFetch([
      ["generativelanguage", (_u, init) => json(JSON.parse(String(init!.body)).tools ? callTool : geminiText("final"))],
    ]);
    const res = await withTools({ prompt: "analyse", tools: [search], maxRounds: 4 });
    expect(res.text).toBe("final");
    expect(res.rounds).toBe(4);
    expect(calls).toHaveLength(5);
    expect((calls[4].body as { tools?: unknown }).tools).toBeUndefined();
  });

  it("returns validation errors to the model instead of throwing", async () => {
    let n = 0;
    mockFetch([
      [
        "generativelanguage",
        () =>
          json(
            n++ === 0
              ? { candidates: [{ content: { role: "model", parts: [{ functionCall: { name: "search_evidence", args: { q: 1 } } }] } }] }
              : geminiText("ok"),
          ),
      ],
    ]);
    const res = await withTools({ prompt: "x", tools: [search] });
    expect(res.trace[0].ok).toBe(false);
  });

  it("works on Groq with OpenAI-style tool calls", async () => {
    let n = 0;
    const { calls } = mockFetch([
      [
        "api.groq.com",
        () =>
          json(
            n++ === 0
              ? { choices: [{ message: { role: "assistant", content: null, tool_calls: [{ id: "c1", type: "function", function: { name: "search_evidence", arguments: '{"query":"team"}' } }] } }] }
              : groqText("done"),
          ),
      ],
    ]);
    const res = await withTools({ prompt: "x", tools: [search], provider: "groq" });
    expect(res.text).toBe("done");
    const msgs = (calls[1].body as { messages: Array<Record<string, unknown>> }).messages;
    expect(msgs.at(-1)).toEqual({ role: "tool", tool_call_id: "c1", content: JSON.stringify({ passages: ["about team"] }) });
  });
});

describe("embed", () => {
  it("batches, sets task type and dimension, and normalises", async () => {
    const { calls } = mockFetch([
      ["batchEmbedContents", (_u, init) => {
        const n = JSON.parse(String(init!.body)).requests.length;
        return json({ embeddings: Array.from({ length: n }, () => ({ values: [3, 4, 0, 0] })) });
      }],
    ]);
    const out = await embed(["a", "b"], "query");
    expect(out).toEqual([[0.6, 0.8, 0, 0], [0.6, 0.8, 0, 0]]);
    const req = (calls[0].body as { requests: Array<Record<string, unknown>> }).requests[0];
    expect(req.taskType).toBe("RETRIEVAL_QUERY");
    expect(req.outputDimensionality).toBe(4);
  });
});
