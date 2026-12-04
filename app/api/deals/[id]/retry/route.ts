import { z } from "zod";
import { dealAccess, errorResponse, requireEdit } from "@/lib/access";
import { getRuns, startRun, STAGES } from "@/lib/pipeline/runner";

export const dynamic = "force-dynamic";

const Body = z.object({ stage: z.enum(STAGES.map((s) => s.name) as [string, ...string[]]).optional() });

// Restart the pipeline from a stage (default: the first). Spends model quota, so it's gated.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    requireEdit();
    const { id } = await params;
    const { client, deal } = await dealAccess(id);
    const body = Body.safeParse(await req.json().catch(() => ({})));
    if (!body.success) return Response.json({ error: "Unknown stage" }, { status: 400 });
    await startRun(client, { teamId: deal.team_id, dealId: id, fromStage: body.data.stage });
    await client.from("audit_log").insert({ team_id: deal.team_id, action: "analysis.restart", detail: { deal_id: id, stage: body.data.stage ?? STAGES[0].name } });
    return Response.json({ runs: await getRuns(client, id) });
  } catch (e) {
    return errorResponse(e);
  }
}
