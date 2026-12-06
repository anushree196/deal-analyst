// README screenshots: SCREENSHOTS=1 pnpm e2e --project desktop -g screenshots
// (one chat question → a few Flash-Lite calls). Writes docs/screenshots/*.png.
import { expect, test } from "@playwright/test";

test("screenshots", async ({ page }) => {
  test.skip(!process.env.SCREENSHOTS, "set SCREENSHOTS=1");
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  const shot = (name: string) => page.screenshot({ path: `docs/screenshots/${name}.png` });

  await page.goto("/");
  await shot("01-home");
  await page.getByRole("button", { name: "Try the demo" }).click();
  await expect(page).toHaveURL(/\/deals$/);
  await shot("02-deals");

  await page.getByRole("link", { name: /Loadstar Carbon/ }).first().click();
  await page.getByRole("tab", { name: "Memo" }).click();
  await expect(page.getByText(/Team assessment is based on professional evidence only/).first()).toBeVisible();
  await shot("03-memo");
  await page.getByRole("tab", { name: "Claims" }).click();
  await shot("04-claims");
  await page.getByRole("tab", { name: "Numbers" }).click();
  await shot("05-numbers");

  await page.goto("/deals");
  await page.getByRole("link", { name: /Tallyroute/ }).first().click();
  await page.getByRole("tab", { name: "Scores" }).click();
  await expect(page.getByText(/Thesis fit/i).first()).toBeVisible();
  await shot("06-scores");
  await page.getByRole("tab", { name: "Evidence" }).click();
  await shot("07-evidence");

  await page.getByRole("tab", { name: "Chat" }).click();
  await page.getByLabel("Ask a question about this deal").fill("How does this compare with our past deals?");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(page.getByText(/Sources \(\d+\)/).first()).toBeVisible({ timeout: 90_000 });
  await shot("08-chat");

  await page.goto("/fund");
  await shot("09-fund");
});
