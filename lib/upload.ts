// Deck uploads arrive in pieces (see app/api/deals/[id]/upload); these helpers join them.
import type { SupabaseClient } from "@supabase/supabase-js";
import { AccessError } from "./access";

export const partPath = (path: string, part: number) => `${path}.part${String(part).padStart(2, "0")}`;

export function joinParts(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

export function contentTypeFor(path: string): string {
  return /\.pptx$/i.test(path) ? "application/vnd.openxmlformats-officedocument.presentationml.presentation" : "application/pdf";
}

/** Join the uploaded pieces into the deck file and delete the pieces. Throws if any is missing. */
export async function assembleUpload(client: SupabaseClient, path: string, parts: number): Promise<number> {
  const bucket = client.storage.from("uploads");
  const blobs: Uint8Array[] = [];
  for (let i = 0; i < parts; i++) {
    const { data, error } = await bucket.download(partPath(path, i));
    if (error || !data) throw new AccessError(`Upload piece ${i + 1} of ${parts} is missing; try uploading again`, 400);
    blobs.push(new Uint8Array(await data.arrayBuffer()));
  }
  const file = joinParts(blobs);
  const { error } = await bucket.upload(path, file, { contentType: contentTypeFor(path), upsert: true });
  if (error) throw new Error(`saving the deck failed: ${error.message}`);
  await bucket.remove(Array.from({ length: parts }, (_, i) => partPath(path, i)));
  return file.length;
}
