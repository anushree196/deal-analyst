import { z } from "zod";
import { dealAccess, errorResponse, requireWrite } from "@/lib/access";
import { getRuns, startRun } from "@/lib/pipeline/runner";
import { recordDeckRun, requireDeckQuota } from "@/lib/quota";
import { assembleUpload } from "@/lib/upload";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const Body = z.object({ parts: z.number().int().min(1).max(99) });

// Step 3: join the uploaded pieces into the deck file and start the pipeline (counts against
// the daily limits). The deal page then advances it one stage per request.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { ctx, client, admin, deal, role } = await dealAccess(id);
    requireWrite(role);
    const body = Body.safeParse(await req.json().catch(() => ({})));
    if (!body.success) return Response.json({ error: "Bad request" }, { status: 400 });
    if (deal.status !== "uploading") return Response.json({ runs: await getRuns(client, id) }); // already started
    await requireDeckQuota(admin, ctx.user.id);
    const { data: doc } = await client.from("documents").select("storage_path").eq("deal_id", id).eq("kind", "deck").limit(1).maybeSingle();
    if (!doc?.storage_path) return Response.json({ error: "No deck for this deal" }, { status: 400 });
    await assembleUpload(admin, doc.storage_path, body.data.parts);
    await startRun(admin, { teamId: deal.team_id, dealId: id });
    await recordDeckRun(admin, ctx.user.id);
    await client.from("audit_log").insert({ team_id: deal.team_id, user_id: ctx.user.id, action: "analysis.start", detail: { deal_id: id } });
    return Response.json({ runs: await getRuns(client, id) });
  } catch (e) {
    return errorResponse(e);
  }
}
