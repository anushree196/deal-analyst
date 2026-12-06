// The one entry point for model calls: generate, generateJSON, withTools, embed.
// Every request goes through lib/limiter.ts. If Gemini stays rate-limited (or down) and the
// request is text only, it falls back to Groq.
import { z } from "zod";
import { env } from "./env";
import { embedBatchSize, limited, limitedEmbed, LLMError, type ProviderName } from "./limiter";
import { gemini } from "./providers/gemini";
import { groq } from "./providers/groq";
import { isTextOnly, type ChatMessage, type ChatRequest, type ChatResponse, type EmbedTask, type Part, type Provider, type ToolSpec } from "./providers/types";

export type { Part } from "./providers/types";

const PROVIDERS: Record<ProviderName, Provider> = { gemini, groq };

export interface CallOptions {
  prompt: string | Part[];
  system?: string;
  tier?: "main" | "lite";
  provider?: ProviderName; // default gemini
  fallback?: boolean; // default true
  temperature?: number;
  maxTokens?: number;
  thinking?: "low" | "high";
}

export interface CallMeta {
  provider: ProviderName;
  model: string;
}

function userMessage(prompt: string | Part[]): ChatMessage {
  return { role: "user", parts: typeof prompt === "string" ? [{ text: prompt }] : prompt };
}

/** JSON schema for a Zod type, cleaned for provider APIs. */
export function jsonSchemaOf(schema: z.ZodType): Record<string, unknown> {
  const s = z.toJSONSchema(schema) as Record<string, unknown>;
  delete s.$schema;
  return s;
}

// Models that said their free quota is used up (429 with a long retry delay), and until when.
// Skipping them saves a wasted request per call. Per server instance.
const cooldown = new Map<string, number>();

export function resetCooldowns() {
  cooldown.clear();
}

function noteFailure(model: string, err: unknown) {
  if (err instanceof LLMError && err.isRateLimit && (err.retryAfterMs ?? 0) > 30_000) {
    cooldown.set(model, Date.now() + err.retryAfterMs!);
  }
}

/** Gemini models to try in order: the tier's model, then GEMINI_FALLBACK_MODEL (comma-separated). */
export function geminiChain(tier: "main" | "lite"): string[] {
  const fallbacks = (env("GEMINI_FALLBACK_MODEL") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return [...new Set([gemini.model(tier), ...fallbacks])];
}

async function chat(
  base: Omit<ChatRequest, "model">,
  opts: Pick<CallOptions, "tier" | "provider" | "fallback">,
): Promise<ChatResponse & CallMeta> {
  const primary = PROVIDERS[opts.provider ?? "gemini"];
  const tier = opts.tier ?? "main";
  const allowFallback = opts.fallback !== false;
  // Other Gemini models come before Groq: unlike Groq they can still read PDFs.
  const models = primary.name === "gemini" && allowFallback ? geminiChain(tier) : [primary.model(tier)];

  let lastErr: unknown;
  for (const model of models) {
    if ((cooldown.get(model) ?? 0) > Date.now()) continue;
    try {
      const res = await limited(primary.name, () => primary.chat({ ...base, model }));
      return { ...res, provider: primary.name, model };
    } catch (err) {
      noteFailure(model, err);
      lastErr = err;
      if (!(err instanceof LLMError) || !err.isRetryable) throw err;
      console.warn(`[llm] ${model} failed (${err.status})`);
    }
  }

  if (allowFallback && primary.name === "gemini" && isTextOnly(base.messages)) {
    const fbModel = groq.model(tier);
    console.warn("[llm] falling back to groq");
    const res = await limited("groq", () => groq.chat({ ...base, model: fbModel }));
    return { ...res, provider: "groq", model: fbModel };
  }
  // Groq-first stages (claim checker, rerank) fall back to the Gemini lite chain.
  if (allowFallback && primary.name === "groq") {
    console.warn("[llm] falling back to gemini lite");
    return chat(base, { tier: "lite", provider: "gemini", fallback: false });
  }
  throw lastErr ?? new LLMError(`Every configured ${primary.name === "gemini" ? "Gemini" : "Groq"} model is rate-limited right now; try again later`, primary.name, 429);
}

export async function generate(opts: CallOptions): Promise<{ text: string } & CallMeta> {
  const res = await chat(
    { system: opts.system, messages: [userMessage(opts.prompt)], temperature: opts.temperature, maxTokens: opts.maxTokens },
    opts,
  );
  return { text: res.text, provider: res.provider, model: res.model };
}

/** Pull the first JSON value out of model text (handles ```json fences). */
export function parseJSONText(text: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text);
  const body = (fenced ? fenced[1] : text).trim();
  try {
    return JSON.parse(body);
  } catch {
    const start = body.search(/[[{]/);
    const end = Math.max(body.lastIndexOf("}"), body.lastIndexOf("]"));
    if (start >= 0 && end > start) return JSON.parse(body.slice(start, end + 1));
    throw new Error("Model reply was not JSON");
  }
}

/** Structured output validated with Zod. One repair attempt if the reply doesn't validate. */
export async function generateJSON<T>(
  opts: CallOptions & { schema: z.ZodType<T>; schemaName?: string },
): Promise<{ data: T } & CallMeta> {
  const json = { name: opts.schemaName ?? "result", schema: jsonSchemaOf(opts.schema) };
  const messages: ChatMessage[] = [userMessage(opts.prompt)];
  let lastError = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await chat(
      { system: opts.system, messages, json, temperature: opts.temperature ?? 0, maxTokens: opts.maxTokens, thinking: opts.thinking },
      opts,
    );
    let parsed: unknown;
    try {
      parsed = parseJSONText(res.text);
    } catch (e) {
      lastError = (e as Error).message;
      messages.push({ role: "assistant", text: res.text }, userMessage(`That was not valid JSON (${lastError}). Reply with only the JSON object.`));
      continue;
    }
    const check = opts.schema.safeParse(parsed);
    if (check.success) return { data: check.data, provider: res.provider, model: res.model };
    lastError = z.prettifyError(check.error);
    messages.push(
      { role: "assistant", text: res.text },
      userMessage(`The JSON did not match the schema:\n${lastError}\nReply with the corrected JSON only.`),
    );
  }
  throw new Error(`Structured output failed validation: ${lastError}`);
}

export interface Tool<A = unknown> {
  name: string;
  description: string;
  schema: z.ZodType<A>;
  run(args: A): Promise<unknown>;
}

export interface ToolTraceEntry {
  round: number;
  name: string;
  args: unknown;
  ok: boolean;
}

/**
 * Agent loop with function calling. Hard cap of `maxRounds` tool rounds (default 4); the
 * final round is sent without tools so the model must answer.
 */
export async function withTools(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  opts: CallOptions & { tools: Tool<any>[]; maxRounds?: number; onToolCall?: (name: string, args: unknown) => void },
): Promise<{ text: string; rounds: number; trace: ToolTraceEntry[] } & CallMeta> {
  const maxRounds = opts.maxRounds ?? 4;
  const specs: ToolSpec[] = opts.tools.map((t) => ({ name: t.name, description: t.description, parameters: jsonSchemaOf(t.schema) }));
  const byName = new Map(opts.tools.map((t) => [t.name, t]));
  const messages: ChatMessage[] = [userMessage(opts.prompt)];
  const trace: ToolTraceEntry[] = [];

  for (let round = 0; ; round++) {
    const finalRound = round >= maxRounds;
    const res = await chat(
      {
        system: finalRound
          ? `${opts.system ?? ""}\n\nYou have used all tool rounds. Answer now with the evidence you have.`.trim()
          : opts.system,
        messages,
        tools: finalRound ? undefined : specs,
        temperature: opts.temperature,
        maxTokens: opts.maxTokens,
      },
      opts,
    );
    if (finalRound || res.toolCalls.length === 0) {
      return { text: res.text, rounds: round, trace, provider: res.provider, model: res.model };
    }
    messages.push({ role: "assistant", text: res.text, toolCalls: res.toolCalls, raw: res.raw });
    const results = await Promise.all(
      res.toolCalls.map(async (call) => {
        const tool = byName.get(call.name);
        if (!tool) {
          trace.push({ round, name: call.name, args: call.args, ok: false });
          return { id: call.id, name: call.name, result: { error: `Unknown tool ${call.name}` } };
        }
        const args = tool.schema.safeParse(call.args);
        if (!args.success) {
          trace.push({ round, name: call.name, args: call.args, ok: false });
          return { id: call.id, name: call.name, result: { error: z.prettifyError(args.error) } };
        }
        try {
          opts.onToolCall?.(call.name, args.data);
          const result = await tool.run(args.data);
          trace.push({ round, name: call.name, args: args.data, ok: true });
          return { id: call.id, name: call.name, result };
        } catch (e) {
          trace.push({ round, name: call.name, args: args.data, ok: false });
          return { id: call.id, name: call.name, result: { error: (e as Error).message } };
        }
      }),
    );
    messages.push({ role: "tool", results });
  }
}

/** Embeddings (Gemini; free). Batched, and paced per text (see limitedEmbed). */
export async function embed(texts: string[], task: EmbedTask = "document"): Promise<number[][]> {
  const out: number[][] = [];
  const size = embedBatchSize();
  for (let i = 0; i < texts.length; i += size) {
    const batch = texts.slice(i, i + size);
    out.push(...(await limitedEmbed(batch.length, () => gemini.embed!(batch, task))));
  }
  return out;
}
