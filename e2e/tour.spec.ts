// Visual tour for before/after screenshots (no model calls: no uploads, no chat questions).
// TOUR_DIR=<folder> pnpm e2e --project desktop -g tour   (add BASE_URL=… for the live site)
import { expect, test } from "@playwright/test";

test("tour", async ({ page }) => {
  const dir = process.env.TOUR_DIR;
  test.skip(!dir, "set TOUR_DIR");
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(`${page.url()}: ${m.text()}`));
  page.on("pageerror", (e) => errors.push(`${page.url()}: ${e.message}`));
  await page.setViewportSize({ width: 1440, height: 900 });
  const shot = (name: string, fullPage = false) => page.screenshot({ path: `${dir}/${name}.png`, fullPage });

  await page.goto("/");
  await page.waitForTimeout(2500);
  await shot("01-home");
  for (let y = 0; y < 6000; y += 500) {
    await page.mouse.wheel(0, 500);
    await page.waitForTimeout(150);
  }
  await page.waitForTimeout(800);
  await shot("01-home-full", true);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.getByRole("button", { name: "Try the demo" }).first().click();
  await expect(page).toHaveURL(/\/deals$/);
  await page.waitForTimeout(1500);
  await shot("02-deals");
  await page.getByRole("link", { name: /Loadstar Carbon/ }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: /Loadstar Carbon/ })).toBeVisible();
  for (const tab of ["Memo", "Scores", "Claims", "Numbers", "Evidence", "Chat"]) {
    await page.getByRole("tab", { name: tab }).click();
    await page.waitForTimeout(500);
    await shot(`03-loadstar-${tab.toLowerCase()}`);
  }
  await page.goto("/fund");
  await shot("04-fund");
  await page.goto("/activity");
  await shot("05-activity");
  await page.goto("/login");
  await shot("06-login");
  await page.goto("/nope-404");
  await shot("07-404");
  console.log(`console errors: ${errors.length}\n${errors.join("\n")}`);
});
