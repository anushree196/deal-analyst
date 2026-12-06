// Done-when for session 2.5: chat on the demo deal answers with citations to past memos, and a
// user outside the demo team can't reach its evidence through the chat tools (RLS).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { adminClient, cleanup, LIVE, makeUser, type TestUser } from "./setup";

describe.skipIf(!LIVE)("deal chat (live)", () => {
  let demoTeam = "";
  let dealId = "";
  let company = "";
  let u: TestUser;
  let ownTeam = "";

  beforeAll(async () => {
    const { data: team } = await adminClient().from("teams").select("id").eq("is_demo", true).eq("name", "Northbeam Seed").single();
    demoTeam = team!.id;
    const { data: deal } = await adminClient().from("deals").select("id, company_name").eq("team_id", demoTeam).ilike("company_name", "%loadstar%").limit(1).single();
    dealId = deal!.id;
    company = deal!.company_name;
    u = await makeUser("chat");
    ownTeam = (await u.client.rpc("create_team", { team_name: "Chat test" })).data as string;
  });
  afterAll(() => cleanup([ownTeam]));

  it("answers a comparison question citing the fund's past memos", async () => {
    const { answerQuestion } = await import("@/lib/chat");
    const a = await answerQuestion(adminClient(), { teamId: demoTeam, dealId, company, question: "How does this compare with our past deals?" });
    console.log(a.tools, "\n", a.text);
    expect(a.tools.length).toBeGreaterThan(0);
    expect(a.sources.some((s) => s.kind === "past_memo" || s.kind === "ic_note")).toBe(true);
    expect(a.text).toMatch(/\[S\d+\]/);
  }, 120_000);

  it("tools see nothing of a team the user isn't in", async () => {
    const { chatTools } = await import("@/lib/chat");
    const { SourceRegistry } = await import("@/lib/citations");
    const tools = chatTools(u.client, { teamId: demoTeam, dealId }, new SourceRegistry());
    const run = (name: string, args: unknown) => (tools.find((t) => t.name === name)!.run as (a: unknown) => Promise<unknown>)(args);
    expect(await run("search_evidence", { query: "traction revenue" })).toEqual([]);
    expect(await run("get_slide", { number: 1 })).toEqual({ error: "No slide 1" });
    expect(await run("get_past_memo", { company: "Haulwise" })).toEqual({ error: "No past memo mentions Haulwise" });
  }, 60_000);
});
