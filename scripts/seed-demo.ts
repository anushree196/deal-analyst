// Seeds the demo fund team and the Loadstar Carbon deal, uploads the synthetic deck and runs
// the pipeline stages that exist so far. Idempotent; --force re-runs the analysis.
// Run: pnpm demo:seed [--force | --from <stage>]
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { parse } from "yaml";

const ROOT = path.resolve(__dirname, "..");
if (existsSync(path.join(ROOT, ".env.local"))) process.loadEnvFile(path.join(ROOT, ".env.local"));

const DECK_KEY = process.argv.includes("--deck") ? process.argv[process.argv.indexOf("--deck") + 1] : "deck";

async function main() {
  const force = process.argv.includes("--force");
  const from = process.argv.includes("--from") ? process.argv[process.argv.indexOf("--from") + 1] : undefined;
  const { advance, getRuns, STAGES, startRun } = await import("../lib/pipeline/runner");
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false },
  });
  const facts = parse(readFileSync(path.join(ROOT, "data/demo/_facts.yaml"), "utf8")) as {
    fund: {
      name: string;
      focus: string;
      geographies: string[];
      stages: string[];
      cheque: { min_usd: number; max_usd: number };
      must_haves: string[];
      nice_to_haves: string[];
      red_flags: string[];
      weights: { team: number; market: number; product: number; traction: number; thesis_fit: number };
    };
  } & Record<string, { company: string; website: string; sector: string; geography: string; stage: string; file?: string; date?: string }>;
  const deckFacts = facts[DECK_KEY] as { company: string; website: string; sector: string; geography: string; stage: string; file?: string; date?: string };
  if (!deckFacts?.company) throw new Error(`no deck "${DECK_KEY}" in _facts.yaml`);
  const DECK_FILE = deckFacts.file ?? "loadstar-carbon-deck.pdf";

  // Team
  let { data: team } = await db.from("teams").select("id").eq("name", facts.fund.name).eq("is_demo", true).maybeSingle();
  if (!team) {
    ({ data: team } = await db.from("teams").insert({ name: facts.fund.name, is_demo: true }).select("id").single());
    console.log("created demo team");
  }
  const teamId = team!.id as string;

  // Fund memory: thesis (structured, straight from the facts file) + thesis text + past memos / IC notes.
  const { addFundDocument, frontMatter, getThesis, saveThesis } = await import("../lib/fund");
  if (!(await getThesis(db, teamId)) || force) {
    const f = facts.fund;
    await saveThesis(db, teamId, {
      fund_name: f.name,
      focus: f.focus,
      stages: f.stages,
      sectors: ["Climate software", "Supply chain software"],
      geographies: f.geographies,
      cheque_min_usd: f.cheque.min_usd,
      cheque_max_usd: f.cheque.max_usd,
      must_haves: f.must_haves,
      nice_to_haves: f.nice_to_haves,
      red_flags: f.red_flags,
      weights: f.weights,
    });
    console.log("saved thesis");
  }
  const { data: have } = await db.from("documents").select("title").eq("team_id", teamId).is("deal_id", null);
  const titles = new Set((have ?? []).map((d) => d.title));
  const fundFiles = ["thesis.md", ...readdirSync(path.join(ROOT, "data/demo/memos")).map((f) => `memos/${f}`)];
  for (const file of fundFiles) {
    const { meta, body } = frontMatter(readFileSync(path.join(ROOT, "data/demo", file), "utf8"));
    const title = meta.title ?? file;
    if (titles.has(title)) continue;
    const kind = (meta.kind ?? "past_memo") as "past_memo" | "ic_note" | "thesis";
    const decision = meta.decision === "invested" || meta.decision === "passed" ? meta.decision : null;
    const company = meta.company ?? (/IC discussion — (.+?)( seed)?$/.exec(title)?.[1] ?? null);
    const r = await addFundDocument(db, { teamId, kind, title, company, date: meta.date ?? null, decision, text: body });
    console.log(`fund memory: ${title} (${r.chunks} chunks)`);
  }

  // Deal
  let { data: deal } = await db.from("deals").select("id").eq("team_id", teamId).eq("company_name", deckFacts.company).maybeSingle();
  if (!deal) {
    ({ data: deal } = await db
      .from("deals")
      .insert({ team_id: teamId, company_name: deckFacts.company, website: deckFacts.website, sector: deckFacts.sector, geography: deckFacts.geography, stage: deckFacts.stage })
      .select("id")
      .single());
    console.log("created deal");
  }
  const dealId = deal!.id as string;

  // Deck file + document row
  const storagePath = `${teamId}/${dealId}/${DECK_FILE}`;
  let { data: doc } = await db.from("documents").select("id").eq("deal_id", dealId).eq("kind", "deck").maybeSingle();
  if (!doc) {
    const bytes = readFileSync(path.join(ROOT, "data/demo", DECK_FILE));
    const up = await db.storage.from("uploads").upload(storagePath, bytes, { contentType: "application/pdf", upsert: true });
    if (up.error) throw new Error(`upload: ${up.error.message}`);
    ({ data: doc } = await db
      .from("documents")
      .insert({ team_id: teamId, deal_id: dealId, kind: "deck", title: DECK_FILE, storage_path: storagePath, doc_date: deckFacts.date ?? "2026-11-15" })
      .select("id")
      .single());
    console.log("uploaded deck");
  }

  // Run
  const runs = await getRuns(db, dealId);
  const done = new Set(runs.filter((r) => r.status === "done").map((r) => r.stage));
  // A stage added in a later session runs on its own; earlier results are kept.
  const firstMissing = STAGES.find((s) => !done.has(s.name))?.name;
  if (force || from || firstMissing) {
    if (from) {
      await startRun(db, { teamId, dealId, fromStage: from });
    } else if (force) {
      await db.from("documents").update({ status: "pending" }).eq("id", doc!.id);
      await startRun(db, { teamId, dealId });
    } else if (!runs.some((r) => r.status === "pending")) {
      // Only the stages added since the last seed; finished later stages are kept.
      const missing = STAGES.filter((s) => !runs.some((r) => r.stage === s.name)).map((s) => s.name);
      if (missing.length && runs.length) await db.from("analysis_runs").insert(missing.map((stage) => ({ deal_id: dealId, team_id: teamId, stage, status: "pending" })));
      else await startRun(db, { teamId, dealId, fromStage: firstMissing });
    }
    for (;;) {
      const r = await advance(db, dealId);
      if (r.state === "ran") console.log(`${r.stage}: ${r.status}${r.error ? ` — ${r.error}` : ""}`);
      if (r.state === "finished" || r.state === "blocked" || (r.state === "ran" && r.status === "error")) break;
      if (r.state === "busy") await new Promise((res) => setTimeout(res, 3000));
    }
  } else console.log("analysis already complete (use --force to re-run)");

  // Fixture of what the deck reader produced, so tests needn't re-read the PDF (saves Flash quota).
  const { data: slides } = await db.from("slides").select("number, title, text, tables, chart_values, image_heavy").eq("document_id", doc!.id).order("number");
  if (slides?.length && DECK_KEY === "deck") {
    mkdirSync(path.join(ROOT, "tests/fixtures"), { recursive: true });
    writeFileSync(path.join(ROOT, "tests/fixtures/loadstar-slides.json"), JSON.stringify(slides.map((s) => ({ ...s, visual_notes: null })), null, 2) + "\n");
  }

  const { data: ext } = await db.from("extractions").select("json").eq("deal_id", dealId).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (ext) {
    const j = ext.json as { fields: Record<string, { value_text: string; slide: number; grounding: { status: string } } | null>; warnings: string[] };
    for (const [k, f] of Object.entries(j.fields)) if (f) console.log(`  ${k.padEnd(22)} ${f.value_text.padEnd(28)} S${f.slide} ${f.grounding.status}`);
    console.log("warnings:", j.warnings);
  }
  console.log(`deal page: /deals/${dealId}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
