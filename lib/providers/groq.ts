// Groq (OpenAI-compatible chat API, free plan). It can't read PDFs; the "vision" tier model
// (GROQ_VISION_MODEL) reads images, used to OCR PDF pages when Gemini is out of quota.
import { env, requireEnv } from "../env";
import { LLMError, parseRetryAfter } from "../limiter";
import type { ChatMessage, ChatRequest, ChatResponse, Provider, ToolCall } from "./types";

export const GROQ_BASE = "https://api.groq.com/openai/v1";

type OMessage = Record<string, unknown>;

export function toGroqMessages(system: string | undefined, messages: ChatMessage[]): OMessage[] {
  const out: OMessage[] = [];
  if (system) out.push({ role: "system", content: system });
  for (const m of messages) {
    if (m.role === "user") {
      const images = m.parts.filter((p): p is { inline: { mimeType: string; data: string } } => "inline" in p && p.inline.mimeType.startsWith("image/"));
      for (const p of m.parts) {
        if (!("text" in p) && !images.includes(p as (typeof images)[number])) throw new LLMError("Groq cannot read files; use Gemini for this step", "groq", 400);
      }
      if (!images.length) {
        out.push({ role: "user", content: m.parts.map((p) => ("text" in p ? p.text : "")).join("\n") });
        continue;
      }
      // Image-reading models take OpenAI-style content parts.
      out.push({
        role: "user",
        content: m.parts.map((p) =>
          "text" in p ? { type: "text", text: p.text } : { type: "image_url", image_url: { url: `data:${(p as (typeof images)[number]).inline.mimeType};base64,${(p as (typeof images)[number]).inline.data}` } },
        ),
      });
    } else if (m.role === "assistant") {
      if (m.raw?.provider === "groq") {
        out.push(m.raw.value as OMessage);
        continue;
      }
      out.push({
        role: "assistant",
        content: m.text ?? "",
        ...(m.toolCalls?.length
          ? {
              tool_calls: m.toolCalls.map((c) => ({
                id: c.id,
                type: "function",
                function: { name: c.name, arguments: JSON.stringify(c.args) },
              })),
            }
          : {}),
      });
    } else {
      for (const r of m.results) {
        out.push({ role: "tool", tool_call_id: r.id, content: JSON.stringify(r.result) });
      }
    }
  }
  return out;
}

export function buildGroqBody(req: ChatRequest, jsonMode: "schema" | "object" = "schema") {
  let system = req.system;
  let response_format: unknown;
  if (req.json) {
    if (jsonMode === "schema") {
      response_format = { type: "json_schema", json_schema: { name: req.json.name, schema: req.json.schema, strict: false } };
    } else {
      response_format = { type: "json_object" };
      system = `${system ?? ""}\n\nReply with one JSON object matching this JSON schema:\n${JSON.stringify(req.json.schema)}`.trim();
    }
  }
  return {
    model: req.model,
    messages: toGroqMessages(system, req.messages),
    ...(req.temperature !== undefined ? { temperature: req.temperature } : {}),
    ...(req.maxTokens !== undefined ? { max_completion_tokens: req.maxTokens } : {}),
    ...(req.tools?.length
      ? {
          tools: req.tools.map((t) => ({
            type: "function",
            function: { name: t.name, description: t.description, parameters: t.parameters },
          })),
        }
      : {}),
    ...(response_format ? { response_format } : {}),
  };
}

interface OResponse {
  choices?: Array<{
    message?: { content?: string | null; tool_calls?: Array<{ id: string; function: { name: string; arguments: string } }> };
  }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

export function parseGroqResponse(json: OResponse): ChatResponse {
  const msg = json.choices?.[0]?.message;
  if (!msg) throw new LLMError("Groq returned no message", "groq", 502);
  const toolCalls: ToolCall[] = (msg.tool_calls ?? []).map((c) => {
    let args: Record<string, unknown> = {};
    try {
      args = JSON.parse(c.function.arguments || "{}");
    } catch {
      args = {};
    }
    return { id: c.id, name: c.function.name, args };
  });
  return {
    text: msg.content ?? "",
    toolCalls,
    raw: { provider: "groq", value: { role: "assistant", content: msg.content ?? "", ...(msg.tool_calls ? { tool_calls: msg.tool_calls } : {}) } },
    usage: { inputTokens: json.usage?.prompt_tokens, outputTokens: json.usage?.completion_tokens },
  };
}

async function post(body: unknown): Promise<OResponse> {
  let res: Response;
  const key = requireEnv("GROQ_API_KEY");
  try {
    res = await fetch(`${GROQ_BASE}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
      body: JSON.stringify(body),
    });
  } catch (e) {
    throw new LLMError(`Groq network error: ${(e as Error).message}`, "groq", 503);
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = (json as { error?: { message?: string } }).error?.message ?? res.statusText;
    throw new LLMError(`Groq ${res.status}: ${msg}`, "groq", res.status, parseRetryAfter(res.headers.get("retry-after")));
  }
  return json as OResponse;
}

export const groq: Provider = {
  name: "groq",
  // One text model ("lite" uses the same) and an image-reading model for OCR.
  model: (tier) => requireEnv(tier === "vision" ? "GROQ_VISION_MODEL" : "GROQ_MODEL"),
  async chat(req) {
    try {
      return parseGroqResponse(await post(buildGroqBody(req, "schema")));
    } catch (e) {
      // Some Groq models don't support json_schema; retry once in plain JSON mode.
      if (req.json && e instanceof LLMError && e.status === 400 && /response_format|json_schema/i.test(e.message)) {
        return parseGroqResponse(await post(buildGroqBody(req, "object")));
      }
      throw e;
    }
  },
};

export async function groqHealth(): Promise<string> {
  const model = env("GROQ_MODEL");
  const res = await fetch(`${GROQ_BASE}/models/${model}`, {
    headers: { authorization: `Bearer ${requireEnv("GROQ_API_KEY")}` },
  });
  if (!res.ok) {
    const j = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    throw new Error(`${res.status} ${j.error?.message ?? res.statusText}`);
  }
  return `model ${model} available`;
}
