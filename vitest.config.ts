import { defineConfig } from "vitest/config";
import tsconfigPaths from "vite-tsconfig-paths";

// `pnpm test` runs offline with mocks. `pnpm test:live` (mode "live") sets LIVE=1 and runs
// tests/live.test.ts against the real services using .env.local.
export default defineConfig(({ mode }) => ({
  plugins: [tsconfigPaths()],
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts", "lib/**/*.test.ts"],
    exclude: ["e2e/**", "node_modules/**"],
    env: mode === "live" ? { LIVE: "1" } : {},
    testTimeout: mode === "live" ? 60_000 : 5_000,
  },
}));
