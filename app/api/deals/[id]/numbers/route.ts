import { z } from "zod";
import { dealAccess, errorResponse, requireWrite } from "@/lib/access";
import { parseNumber } from "@/lib/numbers";
import { FIELD_KEYS } from "@/lib/schemas/deal";

export const dynamic = "force-dynamic";

const Body = z.union([
  z.object({
    field: z.enum(FIELD_KEYS),
    value_text: z.string().trim().min(1).max(200),
    unit: z.string().trim().max(40).nullable().optional(),
    period: z.string().trim().max(60).nullable().optional(),
  }),
  z.object({ field: z.enum(FIELD_KEYS), reset: z.literal(true) }),
]);

// Edit one number on the Numbers tab. Stored in extractions.edited_json; later stages use it.
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { ctx, client, deal, role } = await dealAccess(id);
    requireWrite(role);
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return Response.json({ error: "Invalid edit" }, { status: 400 });
    const body = parsed.data;

    const { data: ext, error } = await client
      .from("extractions")
      .select("id, json, edited_json")
      .eq("deal_id", id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!ext) return Response.json({ error: "No extraction yet" }, { status: 409 });

    const edited = { ...((ext.edited_json as Record<string, unknown>) ?? {}) };
    const before = (ext.json as { fields: Record<string, { value_text?: string } | null> }).fields[body.field]?.value_text ?? null;
    if ("reset" in body) delete edited[body.field];
    else {
      edited[body.field] = {
        value_text: body.value_text,
        value: parseNumber(body.value_text),
        ...(body.unit !== undefined ? { unit: body.unit } : {}),
        ...(body.period !== undefined ? { period: body.period } : {}),
        edited: true,
      };
    }
    const { error: ue } = await client.from("extractions").update({ edited_json: edited }).eq("id", ext.id);
    if (ue) throw new Error(ue.message);
    await client.from("audit_log").insert({
      team_id: deal.team_id,
      user_id: ctx.user.id,
      action: "numbers.edit",
      detail: { deal_id: id, field: body.field, before, after: "reset" in body ? null : body.value_text },
    });
    return Response.json({ ok: true, edited });
  } catch (e) {
    return errorResponse(e);
  }
}
