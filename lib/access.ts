// TEMPORARY access layer until sign-in lands (session 2.1).
// Pages and API routes serve only demo teams (teams.is_demo) through the service-role client,
// and anything that writes or spends model quota is off unless ALLOW_DEMO_EDITS=1 (local dev).
// Session 2.1 replaces this with the signed-in user's client so RLS does the scoping.
import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "./supabase/admin";

export class AccessError extends Error {
  constructor(
    message: string,
    public status: 400 | 403 | 404 | 429,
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

/**
 * Uploads spend Flash quota (20/day), so until sign-in they need ALLOW_DEMO_EDITS (local) or the
 * UPLOAD_CODE shared by the owner, and the demo workspace takes at most UPLOAD_DAILY_LIMIT a day.
 */
export function canUpload(code: string | null | undefined): boolean {
  if (canEdit()) return true;
  // Trim both: a pasted env value or a phone keyboard easily adds a space or newline.
  const expected = process.env.UPLOAD_CODE?.trim();
  code = code?.trim();
  if (!expected || !code) return false;
  const h = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(h(code), h(expected));
}

export function requireUpload(code: string | null | undefined) {
  if (!canUpload(code)) throw new AccessError(process.env.UPLOAD_CODE ? "Wrong access code" : "Uploads are switched off on the public demo", 403);
}

/** The workspace uploads go to until sign-in: the first demo team. */
export async function uploadTeamId(client: SupabaseClient = supabaseAdmin()): Promise<string> {
  const { data, error } = await client.from("teams").select("id").eq("is_demo", true).order("created_at").limit(1).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("No demo workspace; run pnpm demo:seed");
  return data.id;
}

/** A deal still "uploading" after this long was abandoned (the browser never finished). */
export const UPLOAD_STALE_MS = 15 * 60 * 1000;

/** Bytes per upload request: under Vercel's 4.5 MB request body limit. */
export const UPLOAD_CHUNK_BYTES = 3 * 1024 * 1024;

export async function requireUploadQuota(client: SupabaseClient, teamId: string) {
  const limit = Number(process.env.UPLOAD_DAILY_LIMIT ?? 3);
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  // Uploads that never finished don't count.
  const { count, error } = await client
    .from("deals")
    .select("id", { count: "exact", head: true })
    .eq("team_id", teamId)
    .neq("status", "uploading")
    .gte("created_at", since);
  if (error) throw new Error(error.message);
  if ((count ?? 0) >= limit) throw new AccessError(`Daily limit reached (${limit} decks per day on the free tier). Try again tomorrow.`, 429);
}

/** JSON error response for route handlers. */
export function errorResponse(e: unknown): Response {
  if (e instanceof AccessError) return Response.json({ error: e.message }, { status: e.status });
  console.error(e);
  return Response.json({ error: "Something went wrong" }, { status: 500 });
}
