import { errorResponse, requireUser, requireWrite } from "@/lib/access";

export const dynamic = "force-dynamic";

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireUser();
    requireWrite(ctx.team.role);
    const { id } = await params;
    // RLS limits this to the user's teams; deal_id null keeps deal documents out of reach here.
    const { data, error } = await ctx.client.from("documents").delete().eq("id", id).eq("team_id", ctx.team.id).is("deal_id", null).select("id, title");
    if (error) throw new Error(error.message);
    if (!data?.length) return Response.json({ error: "Not found" }, { status: 404 });
    await ctx.client.from("audit_log").insert({ team_id: ctx.team.id, user_id: ctx.user.id, action: "fund.delete", detail: { document_id: id, title: data[0].title } });
    return Response.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
