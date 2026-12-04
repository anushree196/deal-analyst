// Stage 1 — INGEST. Deck → per-slide records → slide-aware chunks (one per slide, split if long).
// Also: plain-text documents (bios, financial notes, memos, thesis) → section chunks.
// Re-running for the same document replaces its slides and chunks.
import type { SupabaseClient } from "@supabase/supabase-js";
import { chunkText } from "../chunk";
import { insertChunks, type NewChunk } from "../indexing";
import { readPdfDeck } from "../parse/pdf";
import { parsePptx } from "../parse/pptx";
import type { DocKind } from "../retrieval";
import { slideSearchText, type Slide } from "../schemas/slides";

export type DeckFormat = "pdf" | "pptx";

export function detectDeckFormat(filename: string, bytes: Uint8Array): DeckFormat {
  if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) return "pdf"; // %PDF
  if (bytes[0] === 0x50 && bytes[1] === 0x4b && /\.pptx$/i.test(filename)) return "pptx"; // zip
  if (/\.pdf$/i.test(filename)) return "pdf";
  if (/\.pptx$/i.test(filename)) return "pptx";
  throw new Error("Unsupported deck format: upload a PDF or PPTX");
}

export interface IngestDeckInput {
  teamId: string;
  dealId: string;
  documentId: string;
  filename: string;
  bytes: Uint8Array;
}

export interface IngestDeckResult {
  format: DeckFormat;
  slides: Slide[];
  warnings: string[];
  chunks: number;
  provider: string | null;
  calls: number;
}

async function setStatus(client: SupabaseClient, documentId: string, status: string, error: string | null = null) {
  await client.from("documents").update({ status, error }).eq("id", documentId);
}

export function slideChunks(input: Omit<IngestDeckInput, "bytes">, slides: Slide[]): NewChunk[] {
  return slides.flatMap((s) => {
    const body = slideSearchText(s);
    if (!body.trim()) return [];
    return chunkText(body, 1800, 200).map((c) => ({
      teamId: input.teamId,
      documentId: input.documentId,
      dealId: input.dealId,
      kind: "deck" as const,
      slideNumber: s.number,
      section: s.title ?? `Slide ${s.number}`,
      text: c.text,
      metadata: { title: input.filename, slide: s.number, image_heavy: s.image_heavy },
      charStart: c.charStart,
      charEnd: c.charEnd,
    }));
  });
}

export async function ingestDeck(client: SupabaseClient, input: IngestDeckInput): Promise<IngestDeckResult> {
  await setStatus(client, input.documentId, "processing");
  try {
    const format = detectDeckFormat(input.filename, input.bytes);
    let slides: Slide[], warnings: string[], provider: string | null = null, calls = 0;
    if (format === "pdf") {
      const r = await readPdfDeck(input.bytes, input.filename);
      ({ slides, warnings, provider, calls } = r);
    } else {
      ({ slides, warnings } = await parsePptx(input.bytes));
    }

    // Idempotent: clear earlier slides/chunks for this document.
    await client.from("chunks").delete().eq("document_id", input.documentId);
    await client.from("slides").delete().eq("document_id", input.documentId);
    const { error } = await client.from("slides").insert(
      slides.map((s) => ({
        team_id: input.teamId,
        document_id: input.documentId,
        number: s.number,
        title: s.title,
        text: s.text,
        tables: s.tables,
        chart_values: s.chart_values,
        image_heavy: s.image_heavy,
      })),
    );
    if (error) throw new Error(`saving slides failed: ${error.message}`);

    const chunks = slideChunks(input, slides);
    await insertChunks(client, chunks);
    await setStatus(client, input.documentId, "ready", warnings.length ? warnings.join("; ") : null);
    return { format, slides, warnings, chunks: chunks.length, provider, calls };
  } catch (e) {
    await setStatus(client, input.documentId, "error", (e as Error).message);
    throw e;
  }
}

/** Split markdown-ish text by headings, then chunk each section. */
export function sectionChunks(text: string): Array<{ section: string | null; text: string; charStart: number; charEnd: number }> {
  const out: Array<{ section: string | null; text: string; charStart: number; charEnd: number }> = [];
  const heads = [...text.matchAll(/^#{1,4}\s+(.+)$/gm)];
  const bounds = heads.length ? heads.map((h, i) => [h.index!, heads[i + 1]?.index ?? text.length, h[1].trim()] as const) : [];
  if (!heads.length || heads[0].index! > 0) bounds.unshift([0, heads[0]?.index ?? text.length, null as unknown as string] as const);
  for (const [start, end, title] of bounds) {
    for (const c of chunkText(text.slice(start, end), 1800, 200)) {
      out.push({ section: title ?? null, text: c.text, charStart: start + c.charStart, charEnd: start + c.charEnd });
    }
  }
  return out;
}

export async function ingestTextDocument(
  client: SupabaseClient,
  input: { teamId: string; dealId: string | null; documentId: string; kind: DocKind; title: string; text: string; metadata?: Record<string, unknown> },
): Promise<number> {
  await client.from("chunks").delete().eq("document_id", input.documentId);
  const chunks = sectionChunks(input.text).map((c) => ({
    teamId: input.teamId,
    documentId: input.documentId,
    dealId: input.dealId,
    kind: input.kind,
    section: c.section,
    text: c.text,
    metadata: { title: input.title, ...input.metadata },
    charStart: c.charStart,
    charEnd: c.charEnd,
  }));
  await insertChunks(client, chunks);
  await setStatus(client, input.documentId, "ready");
  return chunks.length;
}
