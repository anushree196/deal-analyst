// TEMPORARY access layer until sign-in lands (session 2.1).
// Pages and API routes serve only demo teams (teams.is_demo) through the service-role client,
// and anything that writes or spends model quota is off unless ALLOW_DEMO_EDITS=1 (local dev).
// Session 2.1 replaces this with the signed-in user's client so RLS does the scoping.
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "./supabase/admin";

export class AccessError extends Error {
  constructor(
    message: string,
    public status: 403 | 404,
  ) {
    super(message);
  }
}

export interface DealRow {
  id: string;
  team_id: string;
  company_name: string;
  website: string | null;
  stage: string | null;
  sector: string | null;
  geography: string | null;
  status: string;
  recommendation: string | null;
  created_at: string;
}

export async function demoTeamIds(client: SupabaseClient = supabaseAdmin()): Promise<string[]> {
  const { data, error } = await client.from("teams").select("id").eq("is_demo", true);
  if (error) throw new Error(error.message);
  return (data ?? []).map((t) => t.id);
}

export async function listDeals(): Promise<DealRow[]> {
  const client = supabaseAdmin();
  const teams = await demoTeamIds(client);
  if (!teams.length) return [];
  const { data, error } = await client.from("deals").select("*").in("team_id", teams).order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as DealRow[];
}

export async function dealAccess(dealId: string): Promise<{ client: SupabaseClient; deal: DealRow }> {
  if (!/^[0-9a-f-]{36}$/i.test(dealId)) throw new AccessError("Deal not found", 404);
  const client = supabaseAdmin();
  const teams = await demoTeamIds(client);
  const { data, error } = await client.from("deals").select("*").eq("id", dealId).in("team_id", teams).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new AccessError("Deal not found", 404);
  return { client, deal: data as DealRow };
}

export function canEdit(): boolean {
  return process.env.ALLOW_DEMO_EDITS === "1";
}

export function requireEdit() {
  if (!canEdit()) throw new AccessError("The public demo is read-only", 403);
}

/** JSON error response for route handlers. */
export function errorResponse(e: unknown): Response {
  if (e instanceof AccessError) return Response.json({ error: e.message }, { status: e.status });
  console.error(e);
  return Response.json({ error: "Something went wrong" }, { status: 500 });
}
