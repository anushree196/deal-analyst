import { dealAccess, errorResponse } from "@/lib/access";
import { memoFileName, memoMarkdown } from "@/lib/memo-export";
import type { MemoSources } from "@/lib/schemas/memo";

export const dynamic = "force-dynamic";

// GET → the latest memo as a .md download (any member, viewers included).
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { ctx, client, deal } = await dealAccess(id);
    const { data: memo } = await client.from("memos").select("body_md, sources, created_at").eq("deal_id", id).order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (!memo) return Response.json({ error: "No memo yet" }, { status: 404 });
    await client.from("audit_log").insert({ team_id: deal.team_id, user_id: ctx.user.id, action: "memo.export", detail: { deal_id: id } });
    return new Response(memoMarkdown(memo.body_md, (memo.sources as MemoSources).items), {
      headers: {
        "content-type": "text/markdown; charset=utf-8",
        "content-disposition": `attachment; filename="${memoFileName(deal.company_name, memo.created_at)}"`,
      },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
