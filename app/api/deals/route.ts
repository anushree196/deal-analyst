import { z } from "zod";
import { errorResponse, requireUser, requireWrite, UPLOAD_CHUNK_BYTES } from "@/lib/access";
import { requireDeckQuota } from "@/lib/quota";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const MAX_BYTES = 50 * 1024 * 1024; // the `uploads` bucket limit

const Body = z.object({
  company: z.string().trim().min(1).max(120),
  filename: z.string().trim().min(1).max(200),
  size: z.number().int().positive().max(MAX_BYTES),
});

// Step 1 of an upload: create the deal + document in the active workspace. The browser then
// sends the file to /api/deals/[id]/upload in pieces (same origin: phones never call
// supabase.co directly, and each request stays under Vercel's 4.5 MB body limit), then /start.
export async function POST(req: Request) {
  try {
    const ctx = await requireUser();
    requireWrite(ctx.team.role);
    const parsed = Body.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return Response.json({ error: "Give a company name and a PDF or PPTX under 50 MB" }, { status: 400 });
    const { company, filename, size } = parsed.data;
    if (!/\.(pdf|pptx)$/i.test(filename)) return Response.json({ error: "Upload a PDF or PPTX deck" }, { status: 400 });
    await requireDeckQuota(supabaseAdmin(), ctx.user.id);

    // Written as the user: RLS checks they can write to this team.
    const db = ctx.client;
    const teamId = ctx.team.id;
    const { data: deal, error } = await db.from("deals").insert({ team_id: teamId, company_name: company, status: "uploading", created_by: ctx.user.id }).select("id").single();
    if (error) throw new Error(error.message);
    const safe = filename.replace(/[^\w.\-]+/g, "_").slice(-100);
    const doc = await db
      .from("documents")
      .insert({ team_id: teamId, deal_id: deal.id, kind: "deck", title: filename, storage_path: `${teamId}/${deal.id}/${safe}`, status: "pending", created_by: ctx.user.id });
    if (doc.error) throw new Error(doc.error.message);
    await db.from("audit_log").insert({ team_id: teamId, user_id: ctx.user.id, action: "deck.upload", detail: { deal_id: deal.id, filename, size } });
    return Response.json({ dealId: deal.id, chunkBytes: UPLOAD_CHUNK_BYTES, parts: Math.ceil(size / UPLOAD_CHUNK_BYTES) });
  } catch (e) {
    return errorResponse(e);
  }
}
