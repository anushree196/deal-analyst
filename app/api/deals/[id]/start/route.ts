import { z } from "zod";
import { dealAccess, errorResponse, requireUpload } from "@/lib/access";
import { getRuns, startRun } from "@/lib/pipeline/runner";
import { assembleUpload } from "@/lib/upload";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const Body = z.object({ code: z.string().max(200).optional(), parts: z.number().int().min(1).max(99) });

// Step 3: join the uploaded pieces into the deck file and start the pipeline.
// The deal page then advances it one stage per request.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const body = Body.safeParse(await req.json().catch(() => ({})));
    requireUpload(body.success ? body.data.code : undefined);
    if (!body.success) return Response.json({ error: "Bad request" }, { status: 400 });
    const { id } = await params;
    const { client, deal } = await dealAccess(id);
    if (deal.status !== "uploading") return Response.json({ runs: await getRuns(client, id) }); // already started
    const { data: doc } = await client.from("documents").select("storage_path").eq("deal_id", id).eq("kind", "deck").limit(1).maybeSingle();
    if (!doc?.storage_path) return Response.json({ error: "No deck for this deal" }, { status: 400 });
    await assembleUpload(client, doc.storage_path, body.data.parts);
    await startRun(client, { teamId: deal.team_id, dealId: id });
    return Response.json({ runs: await getRuns(client, id) });
  } catch (e) {
    return errorResponse(e);
  }
}
