// Who is asking, and what may they do? Pages and API routes read through the signed-in user's
// Supabase client, so RLS limits them to their own teams. The pipeline writes with the
// service-role client, but only after a check here has passed.
import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "./supabase/admin";
import { supabaseServer } from "./supabase/server";
import { ensureWorkspace, isDemoViewer } from "./workspace";
import { canWrite, pickTeam, TEAM_COOKIE, type Role, type Team } from "./teams";

export { canWrite, pickTeam, TEAM_COOKIE, type Role, type Team };

export class AccessError extends Error {
  constructor(
    message: string,
    public status: 400 | 401 | 403 | 404 | 429,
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
  created_by: string | null;
  created_at: string;
}

export interface UserContext {
  client: SupabaseClient;
  user: { id: string; email: string | null };
  teams: Team[];
  team: Team;
  demoViewer: boolean;
}

/** The signed-in user, their teams and the active one; null when signed out. Cached per request. */
export const getUserContext = cache(async (): Promise<UserContext | null> => {
  const client = await supabaseServer();
  const {
    data: { user },
  } = await client.auth.getUser();
  if (!user) return null;

  const demoViewer = isDemoViewer(user.email);
  let teams = await loadTeams(client, user.id);
  // First visit (or a sign-in path that skipped /auth/callback): set up the workspace now.
  if (!demoViewer && !teams.some((t) => t.role === "owner" && !t.is_demo)) {
    await ensureWorkspace(client, supabaseAdmin(), user.id);
    teams = await loadTeams(client, user.id);
  }
  if (!teams.length) return null;
  const store = await cookies();
  return { client, user: { id: user.id, email: user.email ?? null }, teams, team: pickTeam(teams, store.get(TEAM_COOKIE)?.value), demoViewer };
});

async function loadTeams(client: SupabaseClient, userId: string): Promise<Team[]> {
  const { data, error } = await client.from("memberships").select("role, teams(id, name, is_demo, created_at)").eq("user_id", userId);
  if (error) throw new Error(error.message);
  return (data ?? [])
    .map((m) => {
      const t = m.teams as unknown as { id: string; name: string; is_demo: boolean; created_at: string } | null;
      return t ? { id: t.id, name: t.name, is_demo: t.is_demo, created_at: t.created_at, role: m.role as Role } : null;
    })
    .filter((t): t is Team => t !== null);
}

export async function requireUser(): Promise<UserContext> {
  const ctx = await getUserContext();
  if (!ctx) throw new AccessError("Sign in first", 401);
  return ctx;
}

export function requireWrite(role: Role) {
  if (!canWrite(role)) throw new AccessError("This workspace is read-only for you", 403);
}

/** Deals in the active workspace. */
export async function listDeals(ctx: UserContext): Promise<DealRow[]> {
  const { data, error } = await ctx.client.from("deals").select("*").eq("team_id", ctx.team.id).order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as DealRow[];
}

/**
 * A deal the user can see (RLS decides), with their role on its team. `client` reads as the
 * user; `admin` is for pipeline work and storage once the caller has checked the role.
 */
export async function dealAccess(dealId: string): Promise<{ ctx: UserContext; client: SupabaseClient; admin: SupabaseClient; deal: DealRow; role: Role }> {
  const ctx = await requireUser();
  if (!/^[0-9a-f-]{36}$/i.test(dealId)) throw new AccessError("Deal not found", 404);
  const { data, error } = await ctx.client.from("deals").select("*").eq("id", dealId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new AccessError("Deal not found", 404);
  const deal = data as DealRow;
  const role = ctx.teams.find((t) => t.id === deal.team_id)?.role;
  if (!role) throw new AccessError("Deal not found", 404);
  return { ctx, client: ctx.client, admin: supabaseAdmin(), deal, role };
}

/** A deal still "uploading" after this long was abandoned (the browser never finished). */
export const UPLOAD_STALE_MS = 15 * 60 * 1000;

/** Bytes per upload request: under Vercel's 4.5 MB request body limit. */
export const UPLOAD_CHUNK_BYTES = 3 * 1024 * 1024;

/** JSON error response for route handlers. */
export function errorResponse(e: unknown): Response {
  if (e instanceof AccessError) return Response.json({ error: e.message }, { status: e.status });
  console.error(e);
  return Response.json({ error: "Something went wrong" }, { status: 500 });
}
