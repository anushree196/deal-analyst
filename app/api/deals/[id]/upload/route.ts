import { dealAccess, errorResponse, requireWrite, UPLOAD_CHUNK_BYTES } from "@/lib/access";
import { partPath } from "@/lib/upload";

export const dynamic = "force-dynamic";

// Step 2: one piece of the deck (raw bytes). Stored next to the final path; /start joins them.
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const part = Number(new URL(req.url).searchParams.get("part"));
    if (!Number.isInteger(part) || part < 0 || part > 99) return Response.json({ error: "Bad part number" }, { status: 400 });
    const { client, admin, deal, role } = await dealAccess(id);
    requireWrite(role);
    if (deal.status !== "uploading") return Response.json({ error: "This deal isn't waiting for an upload" }, { status: 409 });
    const bytes = new Uint8Array(await req.arrayBuffer());
    if (!bytes.length || bytes.length > UPLOAD_CHUNK_BYTES) return Response.json({ error: "Bad upload piece" }, { status: 400 });
    const { data: doc } = await client.from("documents").select("storage_path").eq("deal_id", id).eq("kind", "deck").limit(1).single();
    if (!doc?.storage_path) return Response.json({ error: "No deck for this deal" }, { status: 400 });
    const { error } = await admin.storage.from("uploads").upload(partPath(doc.storage_path, part), bytes, { contentType: "application/octet-stream", upsert: true });
    if (error) throw new Error(`storing upload piece failed: ${error.message}`);
    return Response.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
