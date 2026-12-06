// Smoke: the public demo works end to end without spending model quota (no uploads; the chat
// question only runs with SMOKE_CHAT=1).
import { expect, test } from "@playwright/test";

test("signed-out visitors are sent to sign in", async ({ page }) => {
  await page.goto("/deals");
  await expect(page).toHaveURL(/\/login\?next=%2Fdeals/);
  await expect(page.getByRole("button", { name: /Try the demo/ })).toBeVisible();
});

test("demo: deals list → memo, scores, numbers, evidence, activity", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Try the demo" }).click();
  await expect(page).toHaveURL(/\/deals$/);
  await page.getByRole("link", { name: /Loadstar Carbon/ }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: /Loadstar Carbon/ })).toBeVisible();

  // Memo: recommendation, cited sentences, the fixed team disclaimer.
  await page.getByRole("tab", { name: "Memo" }).click();
  await expect(page.getByText(/Team assessment is based on professional evidence only/).first()).toBeVisible();
  const chips = page.locator('a[href^="#memo-S"], a[href*="-S"]');
  expect(await chips.count()).toBeGreaterThan(5);

  await page.getByRole("tab", { name: "Scores" }).click();
  await expect(page.getByText(/Thesis fit/i).first()).toBeVisible();

  await page.getByRole("tab", { name: "Numbers" }).click();
  await expect(page.getByText("$480k").first()).toBeVisible();

  await page.getByRole("tab", { name: "Evidence" }).click();
  await expect(page.getByText(/Similar past deals/i).first()).toBeVisible();

  // Read-only: the demo account can't upload.
  await page.goto("/deals/new");
  await expect(page.getByRole("button", { name: /upload|analyse/i })).toHaveCount(0);

  await page.goto("/activity");
  await expect(page.getByRole("heading", { name: "Activity" })).toBeVisible();
});

test("demo chat answers with citations", async ({ page }) => {
  test.skip(!process.env.SMOKE_CHAT, "spends Flash-Lite quota; set SMOKE_CHAT=1");
  await page.goto("/");
  await page.getByRole("button", { name: "Try the demo" }).click();
  await page.getByRole("link", { name: /Loadstar Carbon/ }).first().click();
  await page.getByRole("tab", { name: "Chat" }).click();
  await page.getByLabel("Ask a question about this deal").fill("What is the monthly burn and runway?");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(page.getByText(/\$45k|14 months/).first()).toBeVisible({ timeout: 60_000 });
});
