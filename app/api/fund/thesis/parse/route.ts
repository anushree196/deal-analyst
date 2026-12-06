import { z } from "zod";
import { errorResponse, requireUser, requireWrite } from "@/lib/access";
import { parseThesisText } from "@/lib/fund";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const Body = z.object({ text: z.string().trim().min(40).max(20_000) });

// Pasted thesis text → a draft of the structured form (Flash-Lite). Not saved until reviewed.
export async function POST(req: Request) {
  try {
    const ctx = await requireUser();
    requireWrite(ctx.team.role);
    const body = Body.safeParse(await req.json().catch(() => null));
    if (!body.success) return Response.json({ error: "Paste at least a few sentences of your thesis" }, { status: 400 });
    return Response.json({ thesis: await parseThesisText(body.data.text) });
  } catch (e) {
    return errorResponse(e);
  }
}
