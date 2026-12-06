// pnpm evals:spotcheck: writes evals/SPOTCHECK.md, up to 30 cited memo sentences (spread across
// the analysed demo/eval deals) with the source text, for a person to tick (PLAN.md 10).
import { existsSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

const ROOT = path.resolve(__dirname, "..");
if (existsSync(path.join(ROOT, ".env.local"))) process.loadEnvFile(path.join(ROOT, ".env.local"));

async function main() {
  const { citationPairs } = await import("../lib/evals/live");
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  const { data: teams } = await db.from("teams").select("id").or("is_demo.eq.true,name.eq.Eval set");
  const { data: memos } = await db.from("memos").select("deal_id, body_md, sources, deals(company_name)").in("team_id", (teams ?? []).map((t) => t.id)).order("created_at", { ascending: false });
  const latest = new Map<string, NonNullable<typeof memos>[number]>();
  for (const m of memos ?? []) if (!latest.has(m.deal_id)) latest.set(m.deal_id, m);
  const per = Math.ceil(30 / Math.max(1, latest.size));
  const lines = ["# Citation spot-check", "", "For each item, tick the box if the source supports every fact in the sentence. Then record the count in PROGRESS.md (Eval results).", ""];
  let n = 0;
  for (const m of latest.values()) {
    const company = (m.deals as unknown as { company_name: string } | null)?.company_name ?? m.deal_id;
    for (const p of citationPairs(m.body_md, (m.sources as { items: import("../lib/citations").Source[] }).items, per)) {
      if (n >= 30) break;
      n++;
      lines.push(`## ${n}. ${company}`, "", `- [ ] **${p.sentence}**`, "", ...p.source.split("\n").map((l) => `  > ${l}`), "");
    }
  }
  writeFileSync(path.join(ROOT, "evals/SPOTCHECK.md"), lines.join("\n"));
  console.log(`wrote ${n} items to evals/SPOTCHECK.md`);
}

main();
