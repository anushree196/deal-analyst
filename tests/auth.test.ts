import { afterEach, describe, expect, it, vi } from "vitest";
import { deckLimits, deckQuotaError, today } from "@/lib/quota";
import { canWrite, pickTeam, safeNext, type Team } from "@/lib/teams";
import { isDemoViewer } from "@/lib/workspace";

afterEach(() => vi.unstubAllEnvs());

const team = (id: string, role: Team["role"], is_demo = false, created_at = "2026-12-01"): Team => ({ id, name: id, role, is_demo, created_at });

describe("roles", () => {
  it("only owners and members write; demo viewers read", () => {
    expect(canWrite("owner")).toBe(true);
    expect(canWrite("member")).toBe(true);
    expect(canWrite("viewer")).toBe(false);
    expect(canWrite(undefined)).toBe(false);
  });
});

describe("active workspace", () => {
  const teams = [team("demo", "viewer", true, "2026-11-01"), team("mine", "owner"), team("theirs", "member", false, "2026-11-15")];
  it("defaults to the user's own workspace, not the demo", () => {
    expect(pickTeam(teams, undefined).id).toBe("mine");
  });
  it("honours the cookie only for a team the user belongs to", () => {
    expect(pickTeam(teams, "demo").id).toBe("demo");
    expect(pickTeam(teams, "someone-elses-team").id).toBe("mine");
  });
  it("the demo account lands on the demo", () => {
    expect(pickTeam([team("demo", "viewer", true)], undefined).id).toBe("demo");
  });
});

describe("post-login redirect", () => {
  it("allows same-site paths only", () => {
    expect(safeNext("/deals/new")).toBe("/deals/new");
    expect(safeNext("https://evil.example")).toBe("/deals");
    expect(safeNext("//evil.example")).toBe("/deals");
    expect(safeNext("/\\evil.example")).toBe("/deals");
    expect(safeNext(null)).toBe("/deals");
  });
});

describe("demo account", () => {
  it("is recognised by email, case-insensitively", () => {
    vi.stubEnv("DEMO_USER_EMAIL", " Demo.Viewer@Example.com ");
    expect(isDemoViewer("demo.viewer@example.com")).toBe(true);
    expect(isDemoViewer("someone@example.com")).toBe(false);
    expect(isDemoViewer(null)).toBe(false);
  });
});

describe("daily deck limits", () => {
  it("defaults to 2 per user and 10 for the site, overridable by env", () => {
    expect(deckLimits()).toEqual({ perUser: 2, global: 10 });
    vi.stubEnv("USER_DAILY_DECKS", "5");
    vi.stubEnv("GLOBAL_DAILY_DECKS", "oops");
    expect(deckLimits()).toEqual({ perUser: 5, global: 10 });
  });
  it("blocks at the user or site limit, site first", () => {
    const limits = { perUser: 2, global: 10 };
    expect(deckQuotaError({ user: 1, global: 9 }, limits)).toBeNull();
    expect(deckQuotaError({ user: 2, global: 3 }, limits)).toMatch(/2 decks today/);
    expect(deckQuotaError({ user: 0, global: 10 }, limits)).toMatch(/whole site/);
  });
  it("keys counters by UTC day", () => {
    expect(today(new Date("2026-12-06T23:30:00-05:00"))).toBe("2026-12-07");
  });
});
