// Audit log (PLAN.md 3.1): every write action appends a row (insert-only table, RLS: members
// read their team's rows). This module turns rows into readable lines for /activity.
import type { SupabaseClient } from "@supabase/supabase-js";

export interface AuditRow {
  id: number;
  user_id: string | null;
  action: string;
  detail: Record<string, unknown>;
  created_at: string;
}

export const ACTION_LABEL: Record<string, string> = {
  "deck.upload": "Uploaded a deck",
  "analysis.start": "Started an analysis",
  "analysis.restart": "Re-ran an analysis",
  "analysis.error": "Analysis step failed",
  "numbers.edit": "Corrected a number",
  "memo.export": "Downloaded a memo",
  "chat.question": "Asked a question",
  "thesis.save": "Saved the thesis",
  "fund.add": "Added to fund memory",
  "fund.delete": "Removed from fund memory",
  "workspace.create": "Created the workspace",
};

/** One readable line per row. Pure. `deals` maps deal id → company name. */
export function describeAudit(row: AuditRow, me: string, deals: Record<string, string>, demoViewer = false) {
  const d = row.detail ?? {};
  // Every demo visitor shares one account, so "You" would be misleading there.
  const who = !row.user_id ? (row.action === "analysis.error" ? "The system" : "Someone") : demoViewer && row.user_id === me ? "A demo visitor" : row.user_id === me ? "You" : "A team member";
  const deal = typeof d.deal_id === "string" ? deals[d.deal_id] ?? "a deleted deal" : null;
  const bits: string[] = [];
  if (typeof d.filename === "string") bits.push(d.filename);
  if (typeof d.stage === "string") bits.push(row.action === "analysis.error" ? `step: ${d.stage}` : `from ${d.stage}`);
  if (typeof d.field === "string") bits.push(d.field);
  if (typeof d.title === "string") bits.push(d.title);
  if (Array.isArray(d.tools) && d.tools.length) bits.push(`tools: ${[...new Set(d.tools)].join(", ")}`);
  if (typeof d.error === "string") bits.push(d.error);
  return {
    who,
    what: ACTION_LABEL[row.action] ?? row.action,
    deal,
    dealId: typeof d.deal_id === "string" ? d.deal_id : null,
    detail: bits.join(" · "),
  };
}

/** The team's latest audit rows plus the names of the deals they mention (RLS-scoped client). */
export async function listAudit(client: SupabaseClient, teamId: string, limit = 100) {
  const { data, error } = await client.from("audit_log").select("id, user_id, action, detail, created_at").eq("team_id", teamId).order("created_at", { ascending: false }).limit(limit);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as AuditRow[];
  const ids = [...new Set(rows.map((r) => r.detail?.deal_id).filter((x): x is string => typeof x === "string"))];
  const { data: deals } = ids.length ? await client.from("deals").select("id, company_name").in("id", ids) : { data: [] };
  return { rows, deals: Object.fromEntries((deals ?? []).map((d) => [d.id, d.company_name ?? "Untitled deal"])) as Record<string, string> };
}
