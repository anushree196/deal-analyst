import { z } from "zod";
import { errorResponse, requireUser, requireWrite } from "@/lib/access";
import { addFundDocument } from "@/lib/fund";
import { DECISIONS, FUND_DOC_KINDS } from "@/lib/schemas/thesis";

export const dynamic = "force-dynamic";
export const maxDuration = 120; // embedding a long memo can wait on the free per-minute limit

const Body = z.object({
  kind: z.enum(FUND_DOC_KINDS),
  title: z.string().trim().min(1).max(200),
  company: z.string().trim().max(120).nullable().optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  decision: z.enum(DECISIONS).nullable().optional(),
  text: z.string().trim().min(50).max(60_000),
});

// Add a past memo, IC note or thesis text to fund memory (chunked + embedded).
export async function POST(req: Request) {
  try {
    const ctx = await requireUser();
    requireWrite(ctx.team.role);
    const body = Body.safeParse(await req.json().catch(() => null));
    if (!body.success) return Response.json({ error: "Give a title and at least a paragraph of text (max 60,000 characters)" }, { status: 400 });
    const d = body.data;
    const r = await addFundDocument(ctx.client, { teamId: ctx.team.id, kind: d.kind, title: d.title, company: d.company || null, date: d.date || null, decision: d.decision ?? null, text: d.text, createdBy: ctx.user.id });
    await ctx.client.from("audit_log").insert({ team_id: ctx.team.id, user_id: ctx.user.id, action: "fund.add", detail: { document_id: r.id, kind: d.kind, title: d.title } });
    return Response.json(r);
  } catch (e) {
    return errorResponse(e);
  }
}
