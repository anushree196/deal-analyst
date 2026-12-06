import { errorResponse, requireUser, requireWrite } from "@/lib/access";
import { saveThesis } from "@/lib/fund";
import { ThesisSchema } from "@/lib/schemas/thesis";

export const dynamic = "force-dynamic";

// Save the active workspace's thesis (reviewed form values).
export async function PUT(req: Request) {
  try {
    const ctx = await requireUser();
    requireWrite(ctx.team.role);
    const parsed = ThesisSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return Response.json({ error: "Check the thesis fields" }, { status: 400 });
    await saveThesis(ctx.client, ctx.team.id, parsed.data);
    await ctx.client.from("audit_log").insert({ team_id: ctx.team.id, user_id: ctx.user.id, action: "thesis.save" });
    return Response.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
