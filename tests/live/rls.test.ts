// Team isolation against the real database (PLAN.md section 9). Runs as real signed-in users.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { adminClient, anonClient, cleanup, LIVE, makeUser, type TestUser } from "./setup";

const VEC = `[${Array.from({ length: Number(process.env.EMBED_DIM ?? 768) }, (_, i) => (i === 0 ? 1 : 0)).join(",")}]`;

describe.skipIf(!LIVE)("RLS: team isolation", () => {
  let a: TestUser, b: TestUser, viewer: TestUser;
  let teamA = "", teamB = "", dealA = "", docA = "";

  beforeAll(async () => {
    [a, b, viewer] = await Promise.all([makeUser("a"), makeUser("b"), makeUser("viewer")]);
    const ta = await a.client.rpc("create_team", { team_name: "RLS Team A" });
    const tb = await b.client.rpc("create_team", { team_name: "RLS Team B" });
    if (ta.error || tb.error) throw new Error(`create_team: ${ta.error?.message ?? tb.error?.message}`);
    teamA = ta.data as string;
    teamB = tb.data as string;
    // Owner adds a read-only viewer (how the demo account works).
    const m = await a.client.from("memberships").insert({ team_id: teamA, user_id: viewer.id, role: "viewer" });
    if (m.error) throw new Error(`add viewer: ${m.error.message}`);

    const deal = await a.client.from("deals").insert({ team_id: teamA, company_name: "SecretCo" }).select("id").single();
    if (deal.error) throw new Error(deal.error.message);
    dealA = deal.data.id;
    const doc = await a.client.from("documents").insert({ team_id: teamA, deal_id: dealA, kind: "deck", title: "SecretCo deck" }).select("id").single();
    if (doc.error) throw new Error(doc.error.message);
    docA = doc.data.id;
    const ch = await a.client.from("chunks").insert({
      team_id: teamA, document_id: docA, deal_id: dealA, kind: "deck", slide_number: 1, text: "SecretCo ARR is 4.2 million dollars", embedding: VEC,
    });
    if (ch.error) throw new Error(ch.error.message);
  });

  afterAll(async () => {
    await cleanup([teamA, teamB].filter(Boolean));
  });

  it("owner sees own team's rows", async () => {
    const { data } = await a.client.from("deals").select("company_name");
    expect(data).toEqual([{ company_name: "SecretCo" }]);
  });

  it("other team can't read any of team A's rows", async () => {
    for (const table of ["teams", "memberships", "deals", "documents", "chunks"]) {
      const { data, error } = await b.client.from(table).select("*").eq(table === "teams" ? "id" : "team_id", teamA);
      expect(error, table).toBeNull();
      expect(data, table).toEqual([]);
    }
  });

  it("other team can't write into team A", async () => {
    const ins = await b.client.from("deals").insert({ team_id: teamA, company_name: "Intruder" });
    expect(ins.error?.message).toMatch(/row-level security/);
    const upd = await b.client.from("deals").update({ company_name: "Hacked" }).eq("id", dealA).select();
    expect(upd.data).toEqual([]);
    const del = await b.client.from("deals").delete().eq("id", dealA).select();
    expect(del.data).toEqual([]);
    const join = await b.client.from("memberships").insert({ team_id: teamA, user_id: b.id, role: "owner" });
    expect(join.error).not.toBeNull();
    const { data } = await a.client.from("deals").select("company_name").eq("id", dealA).single();
    expect(data?.company_name).toBe("SecretCo");
  });

  it("hybrid_search never returns another team's chunks", async () => {
    const args = { p_team_id: teamA, query_text: "SecretCo ARR", query_embedding: VEC, p_deal_id: dealA };
    const own = await a.client.rpc("hybrid_search", args);
    expect(own.error).toBeNull();
    expect(own.data).toHaveLength(1);
    const other = await b.client.rpc("hybrid_search", args);
    expect(other.error).toBeNull();
    expect(other.data).toEqual([]);
  });

  it("anonymous visitors see nothing and can't call search", async () => {
    const anon = anonClient();
    const { data } = await anon.from("deals").select("*");
    expect(data ?? []).toEqual([]);
    const s = await anon.rpc("hybrid_search", { p_team_id: teamA, query_text: "x", query_embedding: VEC });
    expect(s.error).not.toBeNull();
  });

  it("viewers read but can't write; they can still ask chat questions", async () => {
    const read = await viewer.client.from("deals").select("company_name");
    expect(read.data).toEqual([{ company_name: "SecretCo" }]);
    const ins = await viewer.client.from("deals").insert({ team_id: teamA, company_name: "Nope" });
    expect(ins.error?.message).toMatch(/row-level security/);
    const upd = await viewer.client.from("deals").update({ company_name: "Nope" }).eq("id", dealA).select();
    expect(upd.data).toEqual([]);
    const msg = await viewer.client.from("messages").insert({ team_id: teamA, deal_id: dealA, user_id: viewer.id, role: "user", content: { text: "q" } });
    expect(msg.error).toBeNull();
    const spoof = await viewer.client.from("messages").insert({ team_id: teamA, deal_id: dealA, user_id: a.id, role: "user", content: { text: "q" } });
    expect(spoof.error).not.toBeNull();
  });

  it("audit log is insert-only, even for the service role", async () => {
    const ins = await a.client.from("audit_log").insert({ team_id: teamA, user_id: a.id, action: "test.insert" }).select("id").single();
    expect(ins.error).toBeNull();
    const upd = await a.client.from("audit_log").update({ action: "tampered" }).eq("id", ins.data!.id).select();
    expect(upd.error ?? upd.data?.length === 0).toBeTruthy();
    const adminDel = await adminClient().from("audit_log").delete().eq("id", ins.data!.id);
    expect(adminDel.error).not.toBeNull();
    const adminUpd = await adminClient().from("audit_log").update({ action: "tampered" }).eq("id", ins.data!.id);
    expect(adminUpd.error).not.toBeNull();
    const other = await b.client.from("audit_log").select("*").eq("team_id", teamA);
    expect(other.data).toEqual([]);
  });

  it("server-only tables are closed to signed-in users", async () => {
    for (const table of ["cache", "usage_global"]) {
      const { data } = await a.client.from(table).select("*").limit(1);
      expect(data ?? [], table).toEqual([]);
      const ins = await a.client.from(table).insert(table === "cache" ? { key: "x", body: {} } : { deals_run: 1 });
      expect(ins.error, table).not.toBeNull();
    }
  });

  it("storage: files are private to the team", async () => {
    const path = `${teamA}/deck.txt`;
    const up = await a.client.storage.from("uploads").upload(path, new Blob(["confidential"]), { contentType: "text/plain" });
    expect(up.error).toBeNull();
    const own = await a.client.storage.from("uploads").download(path);
    expect(await own.data?.text()).toBe("confidential");
    const other = await b.client.storage.from("uploads").download(path);
    expect(other.error).not.toBeNull();
    const intrude = await b.client.storage.from("uploads").upload(`${teamA}/evil.txt`, new Blob(["x"]));
    expect(intrude.error).not.toBeNull();
    const viewerUp = await viewer.client.storage.from("uploads").upload(`${teamA}/v.txt`, new Blob(["x"]));
    expect(viewerUp.error).not.toBeNull();
  });
});
