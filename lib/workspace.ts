// First-login setup and the shared demo account (PLAN.md section 9).
// - Every real user gets a personal team (they own it, it starts empty) and read-only (viewer)
//   access to the demo fund, so they can switch to it.
// - "Try the demo" signs visitors in as one shared viewer account: it can read the demo fund
//   and chat, but never upload, edit or re-run anything.
import "server-only";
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
export async function demoSignInToken(admin: SupabaseClient): Promise<string> {
  const email = demoViewerEmail();
  let link = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (link.error) {
    const made = await admin.auth.admin.createUser({ email, email_confirm: true });
    if (made.error) throw new Error(`demo account: ${made.error.message}`);
    link = await admin.auth.admin.generateLink({ type: "magiclink", email });
    if (link.error) throw new Error(`demo sign-in: ${link.error.message}`);
  }
  const userId = link.data.user.id;
  // Never more than viewer, whatever happened before.
  const { error } = await admin.from("memberships").delete().eq("user_id", userId).neq("role", "viewer");
  if (error) throw new Error(error.message);
  await addDemoViewer(admin, userId);
  return link.data.properties.hashed_token;
}
