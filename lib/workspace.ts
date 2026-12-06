// First-login setup and the shared demo account (PLAN.md section 9).
// - Every real user gets a personal team (they own it, it starts empty) and read-only (viewer)
//   access to the demo fund, so they can switch to it.
// - "Try the demo" signs visitors in as one shared viewer account: it can read the demo fund
//   and chat, but never upload, edit or re-run anything.
import "server-only";
import { createHmac } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

export const DEFAULT_DEMO_EMAIL = "demo.viewer@example.com";

export function demoViewerEmail(): string {
  return (process.env.DEMO_USER_EMAIL?.trim() || DEFAULT_DEMO_EMAIL).toLowerCase();
}

export function isDemoViewer(email: string | null | undefined): boolean {
  return !!email && email.toLowerCase() === demoViewerEmail();
}

async function demoTeamIds(admin: SupabaseClient): Promise<string[]> {
  const { data, error } = await admin.from("teams").select("id").eq("is_demo", true);
  if (error) throw new Error(error.message);
  return (data ?? []).map((t) => t.id as string);
}

/** Gives the user viewer access to every demo team they aren't already in. */
async function addDemoViewer(admin: SupabaseClient, userId: string): Promise<void> {
  const teams = await demoTeamIds(admin);
  if (!teams.length) return;
  const { error } = await admin
    .from("memberships")
    .upsert(
      teams.map((team_id) => ({ team_id, user_id: userId, role: "viewer" })),
      { onConflict: "team_id,user_id", ignoreDuplicates: true },
    );
  if (error) throw new Error(`demo access failed: ${error.message}`);
}

/**
 * Idempotent. `client` acts as the user (create_team makes the caller the owner); `admin` adds
 * the demo viewer rows, which users can't grant themselves.
 */
export async function ensureWorkspace(client: SupabaseClient, admin: SupabaseClient, userId: string): Promise<{ created: boolean }> {
  const { data, error } = await admin.from("memberships").select("role, teams!inner(is_demo)").eq("user_id", userId).eq("role", "owner").eq("teams.is_demo", false).limit(1);
  if (error) throw new Error(error.message);
  let created = false;
  if (!data?.length) {
    const { error: e } = await client.rpc("create_team", { team_name: "My workspace" });
    if (e) throw new Error(`creating your workspace failed: ${e.message}`);
    created = true;
    await admin.from("audit_log").insert({ user_id: userId, action: "workspace.create" });
  }
  await addDemoViewer(admin, userId);
  return { created };
}

/**
 * The shared demo account: created on first use, viewer on the demo teams only.
 * Returns a one-time token hash the caller exchanges for a session (no password, no email sent).
 */
/**
 * The demo account's password: derived from the service-role key (server-only secret), so no
 * extra env var. A password sign-in is safe when many visitors click "Try the demo" at once;
 * magic-link tokens weren't (each new link invalidated the previous one).
 */
export function demoPassword(): string {
  return createHmac("sha256", process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").update(`demo-viewer:${demoViewerEmail()}`).digest("base64url");
}

/** Creates the demo account or resets its password. Called when a demo sign-in fails. */
export async function ensureDemoAccount(admin: SupabaseClient): Promise<string> {
  const email = demoViewerEmail();
  const made = await admin.auth.admin.createUser({ email, password: demoPassword(), email_confirm: true });
  if (!made.error) return made.data.user.id;
  // Already exists: find it and set the password.
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(`demo account: ${error.message}`);
    const hit = data.users.find((u) => u.email?.toLowerCase() === email);
    if (hit) {
      const up = await admin.auth.admin.updateUserById(hit.id, { password: demoPassword(), email_confirm: true });
      if (up.error) throw new Error(`demo account: ${up.error.message}`);
      return hit.id;
    }
    if (data.users.length < 200) break;
  }
  throw new Error(`demo account: ${made.error.message}`);
}

/** Never more than viewer, whatever happened before; viewer on every demo team. */
export async function enforceDemoViewer(admin: SupabaseClient, userId: string): Promise<void> {
  const { error } = await admin.from("memberships").delete().eq("user_id", userId).neq("role", "viewer");
  if (error) throw new Error(error.message);
  await addDemoViewer(admin, userId);
}
