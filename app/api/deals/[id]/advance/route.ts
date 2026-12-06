import { canWrite, dealAccess, errorResponse } from "@/lib/access";
import { advance, getRuns } from "@/lib/pipeline/runner";

export const dynamic = "force-dynamic";
export const maxDuration = 300; // one stage per request; each stage is designed to finish well under this

// Runs the next pending stage (if any) for owners and members. Viewers (the demo) only get the
// current progress, so visitors never spend model quota; finished analyses are a no-op anyway.
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { client, admin, role } = await dealAccess(id);
    const result = canWrite(role) ? await advance(admin, id) : ({ state: "finished" } as const);
    return Response.json({ result, runs: await getRuns(client, id) });
  } catch (e) {
    return errorResponse(e);
  }
}
