import { z } from "zod";
import { answerQuestion, type ChatTurn } from "@/lib/chat";
import { dealAccess, errorResponse } from "@/lib/access";
import { friendlyError } from "@/lib/errors";
import { recordQuestion, requireQuestionQuota } from "@/lib/quota";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const Body = z.object({
  question: z.string().trim().min(2).max(1000),
  history: z.array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().max(4000) })).max(10).optional(),
});

// Ask a follow-up question. Any member may ask (demo viewers too). Streams NDJSON events:
// {type:"tool", name, args} while the agent searches, then {type:"answer", ...} or {type:"error"}.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { ctx, client, admin, deal } = await dealAccess(id);
    const body = Body.safeParse(await req.json().catch(() => null));
    if (!body.success) return Response.json({ error: "Ask a question (up to 1,000 characters)" }, { status: 400 });
    await requireQuestionQuota(admin, ctx.user.id, ctx.demoViewer);
    await recordQuestion(admin, ctx.user.id);

    const enc = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        const send = (e: unknown) => controller.enqueue(enc.encode(JSON.stringify(e) + "\n"));
        try {
          const answer = await answerQuestion(client, {
            teamId: deal.team_id,
            dealId: id,
            company: deal.company_name,
            question: body.data.question,
            history: body.data.history as ChatTurn[] | undefined,
            onToolCall: (name, args) => send({ type: "tool", name, args }),
          });
          // The demo account is shared by every visitor, so its chats aren't saved (no one sees
          // another visitor's questions). Real workspaces keep the thread for the team.
          if (!ctx.demoViewer) {
            await client.from("messages").insert([
              { deal_id: id, team_id: deal.team_id, user_id: ctx.user.id, role: "user", content: { text: body.data.question } },
              { deal_id: id, team_id: deal.team_id, user_id: ctx.user.id, role: "assistant", content: { text: answer.text, tools: answer.tools }, sources: answer.sources },
            ]);
          }
          await client.from("audit_log").insert({ team_id: deal.team_id, user_id: ctx.user.id, action: "chat.question", detail: { deal_id: id, tools: answer.tools.map((t) => t.name) } });
          send({ type: "answer", text: answer.text, sources: answer.sources, removed: answer.removed.length });
        } catch (e) {
          console.error("chat:", e);
          send({ type: "error", error: friendlyError((e as Error).message ?? "", "your question") });
        }
        controller.close();
      },
    });
    return new Response(stream, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
