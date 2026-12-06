// Done-when for session 2.2: "Similar past deals" returns the right synthetic memo.
// Uses the seeded demo fund (pnpm demo:seed) plus a throwaway team for isolation.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { adminClient, cleanup, LIVE, makeUser, type TestUser } from "./setup";

describe.skipIf(!LIVE)("fund memory (live)", () => {
  let demoTeam = "";
  let u: TestUser;
  let ownTeam = "";

  beforeAll(async () => {
    const { data } = await adminClient().from("teams").select("id").eq("is_demo", true).eq("name", "Northbeam Seed").single();
    demoTeam = data!.id;
    u = await makeUser("fund");
    ownTeam = (await u.client.rpc("create_team", { team_name: "Fund test" })).data as string;
  });
  afterAll(() => cleanup([ownTeam]));

  it("finds the right past deal for a new deal", async () => {
    const { similarPastDeals } = await import("@/lib/fund");
    const top = async (query: string) => (await similarPastDeals(adminClient(), { teamId: demoTeam, query, limit: 3 })).map((d) => d.company);

    const loadstar = await top("Shipment-level Scope 3 emissions for Indian freight shippers. Climate / supply chain software. India");
    expect(loadstar.slice(0, 2).sort()).toEqual(["Carbonsure", "Haulwise"]);
    expect((await top("Autonomous forklifts and pallet robots for warehouses in India"))[0]).toBe("Tarmac Robotics");
    expect((await top("Appointment booking marketplace for truckers at US container ports"))[0]).toBe("Portside");
    expect((await top("Temperature sensors for vaccine shipments"))[0]).toBe("ColdChainIQ");
  });

  it("only searches the team's own memory (RLS)", async () => {
    const { addFundDocument, similarPastDeals } = await import("@/lib/fund");
    const q = "Appointment booking marketplace for truckers at US container ports";
    expect(await similarPastDeals(u.client, { teamId: demoTeam, query: q })).toEqual([]); // not a member

    await addFundDocument(u.client, {
      teamId: ownTeam,
      kind: "past_memo",
      title: "Dockline — investment memo",
      company: "Dockline",
      date: "2025-05-05",
      decision: "invested",
      text: "## Summary\nDockline runs truck appointment booking for container terminals at US ports. We invested $500k at seed.",
    });
    const mine = await similarPastDeals(u.client, { teamId: ownTeam, query: q });
    expect(mine.map((d) => d.company)).toEqual(["Dockline"]);
    expect(mine[0]).toMatchObject({ decision: "invested", kind: "past_memo" });
  });
});
