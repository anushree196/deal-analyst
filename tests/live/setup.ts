// Shared helpers for live tests: load .env.local, make throwaway users and clean them up.
import { existsSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const LIVE = process.env.LIVE === "1";
// Next skips .env.local when NODE_ENV=test, so load it directly.
if (LIVE && existsSync(".env.local")) process.loadEnvFile(".env.local");

const url = () => process.env.NEXT_PUBLIC_SUPABASE_URL!;
const opts = { auth: { persistSession: false, autoRefreshToken: false } };

export function adminClient(): SupabaseClient {
  return createClient(url(), process.env.SUPABASE_SERVICE_ROLE_KEY!, opts);
}

export function anonClient(): SupabaseClient {
  return createClient(url(), process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, opts);
}

export interface TestUser {
  id: string;
  email: string;
  client: SupabaseClient; // signed in as this user; RLS applies
}

const created: string[] = [];

export async function makeUser(label: string): Promise<TestUser> {
  const admin = adminClient();
  const email = `test-${label}-${randomBytes(4).toString("hex")}@deal-analyst.test`;
  const password = randomBytes(18).toString("base64url");
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw new Error(`createUser: ${error.message}`);
  created.push(data.user.id);
  const client = anonClient();
  const signIn = await client.auth.signInWithPassword({ email, password });
  if (signIn.error) throw new Error(`signIn: ${signIn.error.message}`);
  return { id: data.user.id, email, client };
}

/** Deletes teams owned by test users (cascades all their rows), their files, then the users. */
export async function cleanup(teamIds: string[]) {
  const admin = adminClient();
  try {
    for (const t of teamIds) {
      const { data: files } = await admin.storage.from("uploads").list(t);
      if (files?.length) await admin.storage.from("uploads").remove(files.map((f) => `${t}/${f.name}`));
    }
    if (teamIds.length) {
      const { error } = await admin.from("teams").delete().in("id", teamIds);
      if (error) throw new Error(`cleanup teams: ${error.message}`);
    }
  } finally {
    for (const id of created.splice(0)) await admin.auth.admin.deleteUser(id);
    await sweepTestUsers();
  }
}

/** Remove throwaway users (and their teams) left by earlier crashed runs, if older than 10 min. */
export async function sweepTestUsers() {
  const admin = adminClient();
  const { data } = await admin.auth.admin.listUsers({ perPage: 1000 });
  const stale = (data?.users ?? []).filter(
    (u) => u.email?.endsWith("@deal-analyst.test") && Date.now() - new Date(u.created_at).getTime() > 10 * 60_000,
  );
  for (const u of stale) {
    const { data: m } = await admin.from("memberships").select("team_id").eq("user_id", u.id).eq("role", "owner");
    const teams = (m ?? []).map((r) => r.team_id as string);
    if (teams.length) await admin.from("teams").delete().in("id", teams);
    await admin.auth.admin.deleteUser(u.id);
  }
}
