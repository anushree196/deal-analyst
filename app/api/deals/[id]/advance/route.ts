import { dealAccess, errorResponse } from "@/lib/access";
import { advance, getRuns } from "@/lib/pipeline/runner";

export const dynamic = "force-dynamic";
export const maxDuration = 300; // one stage per request; each stage is designed to finish well under this

// Runs the next pending stage (if any). On a finished analysis this is a no-op, so the public
// demo never re-runs anything; starting or retrying a run is gated separately.
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { client } = await dealAccess(id);
    const result = await advance(client, id);
    return Response.json({ result, runs: await getRuns(client, id) });
  } catch (e) {
    return errorResponse(e);
  }
}
