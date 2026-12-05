import { z } from "zod";
import { errorResponse, requireUpload, requireUploadQuota, uploadTeamId } from "@/lib/access";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const MAX_BYTES = 50 * 1024 * 1024; // the `uploads` bucket limit

const Body = z.object({
  company: z.string().trim().min(1).max(120),
  filename: z.string().trim().min(1).max(200),
  size: z.number().int().positive().max(MAX_BYTES),
  code: z.string().max(200).optional(),
});

// Step 1 of an upload: create the deal + document and return a signed upload URL. The browser
// sends the file straight to Supabase Storage (Vercel caps request bodies at 4.5 MB).
export async function POST(req: Request) {
  try {
    const parsed = Body.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return Response.json({ error: "Give a company name and a PDF or PPTX under 50 MB" }, { status: 400 });
    const { company, filename, code } = parsed.data;
    requireUpload(code);
    if (!/\.(pdf|pptx)$/i.test(filename)) return Response.json({ error: "Upload a PDF or PPTX deck" }, { status: 400 });

    const db = supabaseAdmin();
    const teamId = await uploadTeamId(db);
    await requireUploadQuota(db, teamId);

    const { data: deal, error } = await db.from("deals").insert({ team_id: teamId, company_name: company, status: "uploading" }).select("id").single();
    if (error) throw new Error(error.message);
    const safe = filename.replace(/[^\w.\-]+/g, "_").slice(-100);
    const path = `${teamId}/${deal.id}/${safe}`;
    const doc = await db.from("documents").insert({ team_id: teamId, deal_id: deal.id, kind: "deck", title: filename, storage_path: path, status: "pending" });
    if (doc.error) throw new Error(doc.error.message);
    const signed = await db.storage.from("uploads").createSignedUploadUrl(path);
    if (signed.error) throw new Error(signed.error.message);
    await db.from("audit_log").insert({ team_id: teamId, action: "deck.upload", detail: { deal_id: deal.id, filename } });
    return Response.json({ dealId: deal.id, path, token: signed.data.token });
  } catch (e) {
    return errorResponse(e);
  }
}
