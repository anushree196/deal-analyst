// Live end-to-end check of the real sign-in and upload path (spends ~1 deck of free quota).
// LIVE_UPLOAD=1 BASE_URL=https://firstread-deal-analyst.vercel.app pnpm e2e --project desktop -g "live upload"
// A throwaway *@deal-analyst.test user signs in through /auth/callback, uploads the synthetic
// Loadstar deck, waits for every stage, opens memo/claims and asks one chat question; the user,
// workspace and files are deleted afterwards.
import { existsSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";

test("live upload", async ({ page, baseURL }) => {
  test.skip(!process.env.LIVE_UPLOAD, "spends quota; set LIVE_UPLOAD=1");
  test.setTimeout(12 * 60_000);
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  const email = `e2e-upload-${randomBytes(4).toString("hex")}@deal-analyst.test`;
  const { data: created, error } = await admin.auth.admin.createUser({ email, email_confirm: true });
  if (error) throw error;
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  try {
    // 1. Where does Supabase's own magic link send people? (Site URL / redirect allow-list.)
    const probe = await admin.auth.admin.generateLink({ type: "magiclink", email, options: { redirectTo: `${baseURL}/auth/callback` } });
    const hop = await fetch(probe.data.properties!.action_link, { redirect: "manual" });
    console.log(`supabase magic link redirects to: ${(hop.headers.get("location") ?? "").replace(/#.*$/, "#…").replace(/\?.*$/, "?…")}`);

    // 2. Sign in through the app's callback (token_hash form, as the email template uses).
    const link = await admin.auth.admin.generateLink({ type: "magiclink", email });
    await page.goto(`/auth/callback?token_hash=${link.data.properties!.hashed_token}&type=magiclink&next=/deals`);
    await expect(page).toHaveURL(/\/deals$/);
    await expect(page.getByText(/No deals yet/)).toBeVisible();

    // 3. Upload and analyse.
    await page.goto("/deals/new");
    await page.getByLabel("Company name").fill("Loadstar Carbon");
    await page.getByLabel(/Pitch deck/).setInputFiles("data/demo/loadstar-carbon-deck.pdf");
    const t0 = Date.now();
    await page.getByRole("button", { name: "Analyse deck" }).click();
    await expect(page).toHaveURL(/\/deals\/[0-9a-f-]{36}$/, { timeout: 120_000 });
    await expect(page.getByText(/Analysis complete|A step needs attention/)).toBeVisible({ timeout: 10 * 60_000 });
    console.log(`pipeline finished in ${Math.round((Date.now() - t0) / 1000)} s`);
    await expect(page.getByText("Analysis complete")).toBeVisible();
    await page.reload();

    await page.getByRole("tab", { name: "Memo" }).click();
    await expect(page.getByText(/Team assessment is based on professional evidence only/).first()).toBeVisible();
    expect(await page.locator('a[href*="-S"]').count()).toBeGreaterThan(5);
    await page.getByRole("tab", { name: /Claims/ }).click();
    await expect(page.getByText("Contradicted").first()).toBeVisible();

    // 4. One chat question.
    await page.getByRole("tab", { name: "Chat" }).click();
    await page.getByLabel("Ask a question about this deal").fill("What is the monthly burn and runway?");
    await page.getByRole("button", { name: "Ask", exact: true }).click();
    await expect(page.getByText(/\$45k|14 months/).first()).toBeVisible({ timeout: 120_000 });
    console.log("chat answered");
    expect(errors).toEqual([]);
  } finally {
    // Only the workspace this user owns. New users are also viewers of the shared demo fund,
    // and deleting every team they belong to once wiped the demo team.
    const { data: m } = await admin.from("memberships").select("team_id, teams!inner(is_demo)").eq("user_id", created.user.id).eq("role", "owner").eq("teams.is_demo", false);
    for (const { team_id } of m ?? []) {
      const { data: folders } = await admin.storage.from("uploads").list(team_id);
      for (const f of folders ?? []) {
        const { data: files } = await admin.storage.from("uploads").list(`${team_id}/${f.name}`);
        const paths = (files ?? []).map((x) => `${team_id}/${f.name}/${x.name}`);
        if (paths.length) await admin.storage.from("uploads").remove(paths);
      }
      await admin.from("teams").delete().eq("id", team_id);
    }
    await admin.auth.admin.deleteUser(created.user.id);
    console.log("cleaned up test user and workspace");
  }
});
