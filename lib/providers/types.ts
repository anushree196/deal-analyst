import type { ProviderName } from "../limiter";

export type Tier = "main" | "lite" | "vision";

/** A piece of user input: text, a file as base64, or a file already uploaded to Gemini's Files API. */
export type Part =
  | { text: string }
  | { inline: { mimeType: string; data: string } }
  | { file: { mimeType: string; uri: string } };

export interface ToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export interface ToolResult {
  id: string;
  name: string;
  result: unknown;
}

export type ChatMessage =
  | { role: "user"; parts: Part[] }
  // `raw` is the provider's own message, replayed as-is to the same provider (Gemini needs its
  // thought signatures back). Other providers rebuild the turn from text + toolCalls.
  | { role: "assistant"; text?: string; toolCalls?: ToolCall[]; raw?: { provider: ProviderName; value: unknown } }
  | { role: "tool"; results: ToolResult[] };

export interface ToolSpec {
  name: string;
  description: string;
  parameters: Record<string, unknown>; // JSON schema (object)
}

export interface ChatRequest {
  model: string;
  system?: string;
  messages: ChatMessage[];
  tools?: ToolSpec[];
  json?: { name: string; schema: Record<string, unknown> };
  temperature?: number;
  maxTokens?: number;
  /** Gemini 3 thinking level; "low" for transcription-style work (much faster). */
  thinking?: "low" | "high";
}

export interface ChatResponse {
  text: string;
  toolCalls: ToolCall[];
  raw?: { provider: ProviderName; value: unknown };
  usage?: { inputTokens?: number; outputTokens?: number };
}

export type EmbedTask = "document" | "query";

export interface Provider {
  name: ProviderName;
  /** "vision" = a model that reads images (Groq OCR fallback for PDF pages). */
  model(tier: Tier): string;
  chat(req: ChatRequest): Promise<ChatResponse>;
  embed?(texts: string[], task: EmbedTask): Promise<number[][]>;
}

export function isTextOnly(messages: ChatMessage[]): boolean {
  return messages.every((m) => m.role !== "user" || m.parts.every((p) => "text" in p));
}
