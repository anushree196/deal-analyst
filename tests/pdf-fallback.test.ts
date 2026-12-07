// Backup PDF reader: used only when every Gemini model is over quota.
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readPdfDeck } from "@/lib/parse/pdf";
import { titleOf } from "@/lib/parse/pdf-fallback";
import { toGroqMessages } from "@/lib/providers/groq";
import { json, mockFetch, setupEnv } from "./helpers";

const quota = { error: { code: 429, message: "You exceeded your current quota", details: [{ "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay: "58000s" }] } };

beforeEach(() => setupEnv());
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("Groq image messages", () => {
  it("sends images as OpenAI-style content parts", () => {
    const out = toGroqMessages("sys", [{ role: "user", parts: [{ text: "Transcribe" }, { inline: { mimeType: "image/jpeg", data: "QUJD" } }] }]);
    expect(out[1]).toEqual({ role: "user", content: [{ type: "text", text: "Transcribe" }, { type: "image_url", image_url: { url: "data:image/jpeg;base64,QUJD" } }] });
  });
  it("still refuses PDFs", () => {
    expect(() => toGroqMessages(undefined, [{ role: "user", parts: [{ inline: { mimeType: "application/pdf", data: "x" } }] }])).toThrow(/cannot read files/);
  });
  it("keeps text-only prompts as a plain string", () => {
    expect(toGroqMessages(undefined, [{ role: "user", parts: [{ text: "a" }, { text: "b" }] }])[0]).toEqual({ role: "user", content: "a\nb" });
  });
});

describe("readPdfDeck backup reader", () => {
  const deck = new Uint8Array(readFileSync("data/demo/loadstar-carbon-deck.pdf"));

  it("reads the text layer when every Gemini model is over quota", async () => {
    vi.stubEnv("GROQ_VISION_MODEL", "test-vision");
    const { calls } = mockFetch([["generativelanguage", () => json(quota, 429)]]);
    const r = await readPdfDeck(deck, "loadstar.pdf");
    expect(r.slides).toHaveLength(12);
    expect(r.slides[5].text).toMatch(/ARR \$480k/);
    expect(r.slides[5].title).toBe("Traction");
    expect(r.warnings[0]).toMatch(/backup reader/);
    expect(calls.some((c) => c.url.includes("groq"))).toBe(false); // text pages need no model
  });

  it("fails as before when no vision model is configured", async () => {
    vi.stubEnv("GROQ_VISION_MODEL", "");
    mockFetch([["generativelanguage", () => json(quota, 429)]]);
    await expect(readPdfDeck(deck, "loadstar.pdf")).rejects.toThrow(/429|quota/i);
  });

  it("picks a short first line as the title", () => {
    expect(titleOf("\n  Traction \nARR $480k")).toBe("Traction");
    expect(titleOf("x".repeat(120))).toBeNull();
  });
});
