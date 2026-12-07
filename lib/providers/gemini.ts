// Google Gemini via the REST API (free tier key from AI Studio).
import { env, envInt, requireEnv } from "../env";
import { LLMError, parseRetryAfter } from "../limiter";
import type { ChatMessage, ChatRequest, ChatResponse, EmbedTask, Provider, ToolCall } from "./types";

export const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta";

type GPart = Record<string, unknown>;
type GContent = { role: "user" | "model"; parts: GPart[] };

async function call(path: string, body: unknown): Promise<unknown> {
  let res: Response;
  const key = requireEnv("GEMINI_API_KEY");
  try {
    res = await fetch(`${GEMINI_BASE}/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify(body),
    });
  } catch (e) {
    throw new LLMError(`Gemini network error: ${(e as Error).message}`, "gemini", 503);
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = (json as { error?: { message?: string } }).error?.message ?? res.statusText;
    throw new LLMError(`Gemini ${res.status}: ${msg}`, "gemini", res.status, parseRetryAfter(res.headers.get("retry-after"), json));
  }
  return json;
}

export function toGeminiContents(messages: ChatMessage[]): GContent[] {
  return messages.map((m): GContent => {
    if (m.role === "user") {
      return {
        role: "user",
        parts: m.parts.map((p) =>
          "text" in p
            ? { text: p.text }
            : "inline" in p
              ? { inlineData: { mimeType: p.inline.mimeType, data: p.inline.data } }
              : { fileData: { mimeType: p.file.mimeType, fileUri: p.file.uri } },
        ),
      };
    }
    if (m.role === "assistant") {
      if (m.raw?.provider === "gemini") return m.raw.value as GContent;
      const parts: GPart[] = [];
      if (m.text) parts.push({ text: m.text });
      for (const c of m.toolCalls ?? []) parts.push({ functionCall: { name: c.name, args: c.args } });
      return { role: "model", parts };
    }
    return {
      role: "user",
      parts: m.results.map((r) => ({ functionResponse: { name: r.name, response: { result: r.result } } })),
    };
  });
}

export function buildGeminiBody(req: ChatRequest) {
  const generationConfig: Record<string, unknown> = {};
  if (req.temperature !== undefined) generationConfig.temperature = req.temperature;
  if (req.maxTokens !== undefined) generationConfig.maxOutputTokens = req.maxTokens;
  if (req.thinking) generationConfig.thinkingConfig = { thinkingLevel: req.thinking };
  if (req.json) {
    generationConfig.responseMimeType = "application/json";
    generationConfig.responseJsonSchema = req.json.schema;
  }
  return {
    contents: toGeminiContents(req.messages),
    ...(req.system ? { systemInstruction: { parts: [{ text: req.system }] } } : {}),
    ...(req.tools?.length
      ? {
          tools: [
            {
              functionDeclarations: req.tools.map((t) => ({
                name: t.name,
                description: t.description,
                parametersJsonSchema: t.parameters,
              })),
            },
          ],
        }
      : {}),
    generationConfig,
  };
}

interface GResponse {
  candidates?: Array<{ content?: GContent; finishReason?: string }>;
  promptFeedback?: { blockReason?: string };
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
}

export function parseGeminiResponse(json: GResponse): ChatResponse {
  if (json.promptFeedback?.blockReason) {
    throw new LLMError(`Gemini blocked the prompt: ${json.promptFeedback.blockReason}`, "gemini", 400);
  }
  const cand = json.candidates?.[0];
  const parts = cand?.content?.parts ?? [];
  let text = "";
  const toolCalls: ToolCall[] = [];
  parts.forEach((p, i) => {
    if (typeof p.text === "string" && !p.thought) text += p.text;
    const fc = p.functionCall as { id?: string; name: string; args?: Record<string, unknown> } | undefined;
    if (fc) toolCalls.push({ id: fc.id ?? `${fc.name}-${i}`, name: fc.name, args: fc.args ?? {} });
  });
  if (!text && toolCalls.length === 0) {
    throw new LLMError(`Gemini returned no content (finishReason: ${cand?.finishReason ?? "none"})`, "gemini", 502);
  }
  return {
    text,
    toolCalls,
    raw: cand?.content ? { provider: "gemini", value: cand.content } : undefined,
    usage: {
      inputTokens: json.usageMetadata?.promptTokenCount,
      outputTokens: json.usageMetadata?.candidatesTokenCount,
    },
  };
}

function normalize(v: number[]): number[] {
  const n = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1;
  return v.map((x) => x / n);
}

export const gemini: Provider = {
  name: "gemini",
  model: (tier) => requireEnv(tier === "lite" ? "GEMINI_LITE_MODEL" : "GEMINI_MODEL"), // Gemini models all read images
  async chat(req) {
    const json = (await call(`models/${req.model}:generateContent`, buildGeminiBody(req))) as GResponse;
    return parseGeminiResponse(json);
  },
  async embed(texts: string[], task: EmbedTask) {
    const model = requireEnv("GEMINI_EMBED_MODEL");
    const dim = envInt("EMBED_DIM");
    const json = (await call(`models/${model}:batchEmbedContents`, {
      requests: texts.map((t) => ({
        model: `models/${model}`,
        content: { parts: [{ text: t }] },
        taskType: task === "query" ? "RETRIEVAL_QUERY" : "RETRIEVAL_DOCUMENT",
        outputDimensionality: dim,
      })),
    })) as { embeddings?: Array<{ values: number[] }> };
    const out = json.embeddings?.map((e) => normalize(e.values)) ?? [];
    if (out.length !== texts.length) throw new LLMError("Gemini returned wrong number of embeddings", "gemini", 502);
    return out;
  },
};

// Free daily quotas are small (preview models: 20 requests/day), so health spends at most one
// tiny generation per hour per server instance, on the lite model. The main model gets a free
// metadata lookup (which can't catch "closed to new users"; live tests cover that).
const HEALTH_TTL_MS = 60 * 60_000;
const healthCache = new Map<string, { at: number; detail: string }>();

async function lookup(model: string): Promise<void> {
  const res = await fetch(`${GEMINI_BASE}/models/${model}`, { headers: { "x-goog-api-key": requireEnv("GEMINI_API_KEY") } });
  if (!res.ok) {
    const j = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    throw new Error(`${model}: ${res.status} ${j.error?.message ?? res.statusText}`);
  }
}

async function probe(model: string): Promise<void> {
  const res = await fetch(`${GEMINI_BASE}/models/${model}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": requireEnv("GEMINI_API_KEY") },
    body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "Reply: ok" }] }], generationConfig: { maxOutputTokens: 16 } }),
  });
  if (!res.ok) {
    const j = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    throw new Error(`${model}: ${res.status} ${j.error?.message ?? res.statusText}`);
  }
}

export async function geminiHealth(): Promise<string> {
  const main = env("GEMINI_MODEL")!;
  const lite = env("GEMINI_LITE_MODEL")!;
  const key = `${main},${lite}`;
  const hit = healthCache.get(key);
  if (hit && Date.now() - hit.at < HEALTH_TTL_MS) return hit.detail;
  await Promise.all([lookup(main), probe(lite)]);
  const detail = `${main} listed, ${lite} generating`;
  healthCache.set(key, { at: Date.now(), detail });
  return detail;
}

export function resetGeminiHealthCache() {
  healthCache.clear();
}

/**
 * Upload a large file (e.g. a 15–50 MB deck) to Gemini's Files API (free; files expire after
 * 48 h) and return a Part that references it. Small files should be sent inline instead.
 */
export async function uploadGeminiFile(bytes: Uint8Array, mimeType: string, displayName: string) {
  const key = requireEnv("GEMINI_API_KEY");
  const start = await fetch(`${GEMINI_BASE.replace("/v1beta", "/upload/v1beta")}/files`, {
    method: "POST",
    headers: {
      "x-goog-api-key": key,
      "X-Goog-Upload-Protocol": "resumable",
      "X-Goog-Upload-Command": "start",
      "X-Goog-Upload-Header-Content-Length": String(bytes.byteLength),
      "X-Goog-Upload-Header-Content-Type": mimeType,
      "content-type": "application/json",
    },
    body: JSON.stringify({ file: { display_name: displayName.slice(0, 100) } }),
  });
  const uploadUrl = start.headers.get("x-goog-upload-url");
  if (!start.ok || !uploadUrl) throw new LLMError(`Gemini file upload start failed: ${start.status}`, "gemini", start.status);
  const done = await fetch(uploadUrl, {
    method: "POST",
    headers: { "X-Goog-Upload-Offset": "0", "X-Goog-Upload-Command": "upload, finalize" },
    body: bytes as BodyInit,
  });
  const json = (await done.json().catch(() => ({}))) as { file?: { uri: string; name: string; state?: string } };
  if (!done.ok || !json.file) throw new LLMError(`Gemini file upload failed: ${done.status}`, "gemini", done.status);
  let file = json.file;
  for (let i = 0; file.state === "PROCESSING" && i < 30; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    const res = await fetch(`${GEMINI_BASE}/${file.name}`, { headers: { "x-goog-api-key": key } });
    file = (await res.json()) as typeof file;
  }
  if (file.state === "FAILED") throw new LLMError("Gemini could not process the uploaded file", "gemini", 422);
  return { file: { mimeType, uri: file.uri } } as const;
}
