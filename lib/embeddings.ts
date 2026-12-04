// Embeddings with a cache keyed by model, size, task and text hash, so the same text is
// never embedded twice (free-tier rule: cache everything).
import { createHash } from "node:crypto";
import { cacheGetMany, cacheSetMany } from "./cache";
import { env } from "./env";
import { embed } from "./llm";
import type { EmbedTask } from "./providers/types";

export function embeddingKey(text: string, task: EmbedTask): string {
  const hash = createHash("sha256").update(text).digest("hex");
  return `emb:${env("GEMINI_EMBED_MODEL")}:${env("EMBED_DIM")}:${task}:${hash}`;
}

export async function embedCached(texts: string[], task: EmbedTask = "document"): Promise<number[][]> {
  const keys = texts.map((t) => embeddingKey(t, task));
  const hits = await cacheGetMany<number[]>(keys);
  const missing = [...new Set(texts.filter((_, i) => !hits.has(keys[i])))];
  if (missing.length) {
    const vectors = await embed(missing, task);
    const rows = missing.map((t, i) => ({ key: embeddingKey(t, task), body: vectors[i] }));
    await cacheSetMany(rows);
    for (const r of rows) hits.set(r.key, r.body);
  }
  return keys.map((k) => hits.get(k)!);
}

/** pgvector text literal, e.g. "[0.1,0.2]". */
export function toPgVector(v: number[]): string {
  return `[${v.join(",")}]`;
}
