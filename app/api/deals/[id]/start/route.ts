import { z } from "zod";
import { dealAccess, errorResponse, requireUpload } from "@/lib/access";
import { getRuns, startRun } from "@/lib/pipeline/runner";

export const dynamic = "force-dynamic";

const Body = z.object({ code: z.string().max(200).optional() });

// Step 2 of an upload: the file is in storage, so start the pipeline. The deal page then advances it.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const body = Body.safeParse(await req.json().catch(() => ({})));
    requireUpload(body.success ? body.data.code : undefined);
    const { id } = await params;
    const { client, deal } = await dealAccess(id);
    const { data: doc } = await client.from("documents").select("storage_path").eq("deal_id", id).eq("kind", "deck").limit(1).maybeSingle();
    if (!doc?.storage_path) return Response.json({ error: "No deck for this deal" }, { status: 400 });
    const folder = doc.storage_path.split("/").slice(0, -1).join("/");
    const name = doc.storage_path.split("/").pop()!;
    const { data: files } = await client.storage.from("uploads").list(folder, { search: name });
    if (!files?.some((f) => f.name === name)) return Response.json({ error: "The deck didn't finish uploading; try again" }, { status: 400 });
    if ((await getRuns(client, id)).length === 0) await startRun(client, { teamId: deal.team_id, dealId: id });
    return Response.json({ runs: await getRuns(client, id) });
  } catch (e) {
    return errorResponse(e);
  }
}
