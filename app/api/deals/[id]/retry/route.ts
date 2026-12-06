import { z } from "zod";
import { dealAccess, errorResponse, requireWrite } from "@/lib/access";
import { getRuns, startRun, STAGES } from "@/lib/pipeline/runner";
import { recordDeckRun, requireDeckQuota } from "@/lib/quota";

export const dynamic = "force-dynamic";

const Body = z.object({ stage: z.enum(STAGES.map((s) => s.name) as [string, ...string[]]).optional() });

// Restart the pipeline from a stage (default: the first). Spends model quota, so it's gated.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { ctx, client, admin, deal, role } = await dealAccess(id);
    requireWrite(role);
    const body = Body.safeParse(await req.json().catch(() => ({})));
    if (!body.success) return Response.json({ error: "Unknown stage" }, { status: 400 });
    // Re-reading an unread deck spends Flash calls like a new analysis, so it counts against the
    // deck quota. (Ingest skips decks that are already read.)
    let rereadsDeck = (body.data.stage ?? STAGES[0].name) === STAGES[0].name;
    if (rereadsDeck) {
      const { data: unread } = await client.from("documents").select("id").eq("deal_id", id).eq("kind", "deck").neq("status", "ready").limit(1);
      rereadsDeck = (unread ?? []).length > 0;
    }
    if (rereadsDeck) await requireDeckQuota(admin, ctx.user.id);
    await startRun(admin, { teamId: deal.team_id, dealId: id, fromStage: body.data.stage });
    if (rereadsDeck) await recordDeckRun(admin, ctx.user.id);
    await client.from("audit_log").insert({ team_id: deal.team_id, user_id: ctx.user.id, action: "analysis.restart", detail: { deal_id: id, stage: body.data.stage ?? STAGES[0].name } });
    return Response.json({ runs: await getRuns(client, id) });
  } catch (e) {
    return errorResponse(e);
  }
}
