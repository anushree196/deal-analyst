import path from "node:path";
import { defineConfig } from "vitest/config";
import tsconfigPaths from "vite-tsconfig-paths";

// `pnpm test` runs offline with mocks. `pnpm test:live` (mode "live") sets LIVE=1 and runs
// tests/live/** against the real services using .env.local.
export default defineConfig(({ mode }) => {
  const live = mode === "live";
  return {
    plugins: [tsconfigPaths()],
    resolve: { alias: { "server-only": path.resolve(__dirname, "tests/stubs/server-only.ts") } },
    test: {
      environment: "node",
      include: live ? ["tests/live/**/*.test.ts"] : ["tests/**/*.test.ts", "lib/**/*.test.ts"],
      exclude: live ? ["node_modules/**"] : ["tests/live/**", "e2e/**", "node_modules/**"],
      env: live ? { LIVE: "1" } : {},
      testTimeout: live ? 120_000 : 5_000,
      hookTimeout: live ? 120_000 : 10_000,
      fileParallelism: !live, // live tests share free-tier rate limits
    },
  };
});
