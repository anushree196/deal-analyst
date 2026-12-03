// Placeholder for a paid model (PLAN.md section 15, item 1) for confidential decks.
// Not wired up: the free build must not call paid APIs.
import type { Provider } from "./types";

export const claudeStub: Omit<Provider, "name"> & { name: "claude" } = {
  name: "claude",
  model: () => {
    throw new Error("Paid provider not configured in the free build");
  },
  chat: async () => {
    throw new Error("Paid provider not configured in the free build");
  },
};
