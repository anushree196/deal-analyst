// Brings analysed deals up to date after new pipeline stages ship: adds the missing stages,
// re-writes the memo (so it uses them) and runs them. Spends ~1 Flash call (memo) per deal.
// Run: pnpm deals:refresh [--deal <id>] [--dry]
import { existsSync } from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

const ROOT = path.resolve(__dirname, "..");
if (existsSync(path.join(ROOT, ".env.local"))) process.loadEnvFile(path.join(ROOT, ".env.local"));

async function main() {
  const only = process.argv.includes("--deal") ? process.argv[process.argv.indexOf("--deal") + 1] : null;
  const dry = process.argv.includes("--dry");
  const { advance, getRuns, STAGES } = await import("../lib/pipeline/runner");
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  let q = db.from("deals").select("id, team_id, company_name, status").eq("status", "analysed");
  if (only) q = q.eq("id", only);
  const { data: deals, error } = await q;
  if (error) throw new Error(error.message);

  for (const d of deals ?? []) {
    const runs = await getRuns(db, d.id);
    const missing = STAGES.filter((s) => !runs.some((r) => r.stage === s.name)).map((s) => s.name);
    if (!missing.length) {
      console.log(`${d.company_name}: up to date`);
      continue;
    }
    console.log(`${d.company_name}: adding ${missing.join(", ")} and re-writing the memo${dry ? " (dry run)" : ""}`);
    if (dry) continue;
    const add = [...new Set([...missing, "memo"])];
    await db.from("analysis_runs").delete().eq("deal_id", d.id).in("stage", add);
    await db.from("analysis_runs").insert(add.map((stage) => ({ deal_id: d.id, team_id: d.team_id, stage, status: "pending" })));
    for (;;) {
      const r = await advance(db, d.id);
      if (r.state === "ran") console.log(`  ${r.stage}: ${r.status}${r.error ? ` — ${r.error}` : ""}`);
      if (r.state !== "ran" || r.status === "error" || !r.next) break;
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
