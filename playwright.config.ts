import { defineConfig, devices } from "@playwright/test";

// Smoke test (3.3). Local: starts `pnpm dev` (needs .env.local). Live site:
// BASE_URL=https://firstread-deal-analyst.vercel.app pnpm e2e
const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";

export default defineConfig({
  testDir: "e2e",
  timeout: 90_000,
  retries: 0,
  expect: { timeout: 20_000 }, // dev server compiles pages on first visit
  use: { baseURL: BASE_URL, trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "phone", use: { ...devices["Pixel 7"] } },
  ],
  webServer: process.env.BASE_URL ? undefined : { command: "pnpm dev", url: BASE_URL, reuseExistingServer: true, timeout: 180_000 },
});
