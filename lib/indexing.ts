// Embed and store chunks. Used by ingest (slides), research (web pages) and fund memory.
import type { SupabaseClient } from "@supabase/supabase-js";
import { embedCached, toPgVector } from "./embeddings";
import { LLMError } from "./limiter";
import type { DocKind } from "./retrieval";

export interface NewChunk {
  teamId: string;
  documentId: string;
  dealId: string | null;
  kind: DocKind;
  text: string;
  slideNumber?: number | null;
  section?: string | null;
  metadata?: Record<string, unknown>;
  charStart?: number;
  charEnd?: number;
}

/** Embeds (cached) and inserts; returns the new chunk ids in input order. */
export async function insertChunks(client: SupabaseClient, chunks: NewChunk[]): Promise<string[]> {
  if (!chunks.length) return [];
  // Embed section + text, matching what the full-text column indexes. If the free embedding
  // quota is used up, store the chunks without vectors: keyword search still finds them
  // (hybrid_search skips the semantic half), so uploads keep working for the day.
  let vectors: number[][] | null = null;
  try {
    vectors = await embedCached(
      chunks.map((c) => (c.section ? `${c.section}\n${c.text}` : c.text)),
      "document",
    );
  } catch (err) {
    if (!(err instanceof LLMError) || !err.isRetryable) throw err;
    console.warn(`[indexing] embeddings unavailable (${err.status}); ${chunks.length} chunks stored for keyword search only`);
  }
  const rows = chunks.map((c, i) => ({
    team_id: c.teamId,
    document_id: c.documentId,
    deal_id: c.dealId,
    kind: c.kind,
    slide_number: c.slideNumber ?? null,
    section: c.section ?? null,
    text: c.text,
    metadata: c.metadata ?? {},
    embedding: vectors ? toPgVector(vectors[i]) : null,
    char_start: c.charStart ?? null,
    char_end: c.charEnd ?? null,
  }));
  const ids: string[] = [];
  for (let i = 0; i < rows.length; i += 100) {
    const { data, error } = await client.from("chunks").insert(rows.slice(i, i + 100)).select("id");
    if (error) throw new Error(`insert chunks failed: ${error.message}`);
    ids.push(...(data as Array<{ id: string }>).map((r) => r.id));
  }
  return ids;
}
