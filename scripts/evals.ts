// pnpm evals [--deck <id>]... [--skip-bias] [--skip-judge]
// Runs every approved deck in evals/decks.yaml that has labels (evals/labels/<id>.yaml) and a
// file, through the real pipeline (results cached in the DB: a deck already analysed isn't
// re-run), then scores it against our labels (PLAN.md 10). Per-deck results go to
// evals/results/<id>.json and the summary table to evals/RESULTS.md.
// Free-tier budget per new deck: ~3 Flash, ~15 Flash-Lite, ~10 Groq calls, ~12 Tavily credits.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { parse } from "yaml";

const ROOT = path.resolve(__dirname, "..");
if (existsSync(path.join(ROOT, ".env.local"))) process.loadEnvFile(path.join(ROOT, ".env.local"));

interface DeckEntry {
  id: string;
  company: string;
  as_of: string;
  status: string;
  file?: string;
  url?: string;
  team?: string;
}

const EVAL_TEAM = "Eval set";
const args = process.argv.slice(2);
const only = args.flatMap((a, i) => (args[i - 1] === "--deck" ? [a] : []));

async function main() {
  const { DeckLabels, biasChanged, scoreFields, scoreClaims, precisionAt, summarise, resultsTable } = await import("../lib/evals/metrics");
  const { citationPairs, judgeCitations, applySwaps, swappedClient } = await import("../lib/evals/live");
  const { advance, getRuns, startRun } = await import("../lib/pipeline/runner");
  const { effectiveFields } = await import("../lib/pipeline/extract");
  const { analyse, loadAnalyseInputs } = await import("../lib/pipeline/analyse");
  const { searchEvidence } = await import("../lib/retrieval");
  const { uncitedSentences } = await import("../lib/citations");
  type DeckResult = import("../lib/evals/metrics").DeckResult;

  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  const decks = (parse(readFileSync(path.join(ROOT, "evals/decks.yaml"), "utf8")) as DeckEntry[]).filter((d) => d.status === "approved" && (!only.length || only.includes(d.id)));

  const { data: demo } = await db.from("teams").select("id").eq("is_demo", true).eq("name", "Northbeam Seed").single();
  async function evalTeam(): Promise<string> {
    const { data } = await db.from("teams").select("id").eq("name", EVAL_TEAM).eq("is_demo", false).maybeSingle();
    if (data) return data.id;
    const { data: t, error } = await db.from("teams").insert({ name: EVAL_TEAM, is_demo: false }).select("id").single();
    if (error) throw new Error(error.message);
    // Same thesis as the demo fund, so thesis fit is scored against something.
    const { data: th } = await db.from("theses").select("json").eq("team_id", demo!.id).maybeSingle();
    if (th) await db.from("theses").insert({ team_id: t.id, json: th.json });
    return t.id;
  }

  async function ensureAnalysed(d: DeckEntry, teamId: string): Promise<string> {
    let { data: deal } = await db.from("deals").select("id").eq("team_id", teamId).eq("company_name", d.company).order("created_at").limit(1).maybeSingle();
    if (!deal) {
      const file = d.file ? path.join(ROOT, d.file) : path.join(ROOT, "evals/decks", `${d.id}.pdf`);
      if (!existsSync(file)) throw new Error(`no file for ${d.id}: run pnpm evals:fetch or save it as evals/decks/${d.id}.pdf`);
      ({ data: deal } = await db.from("deals").insert({ team_id: teamId, company_name: d.company }).select("id").single());
      const storagePath = `${teamId}/${deal!.id}/${d.id}.pdf`;
      const up = await db.storage.from("uploads").upload(storagePath, readFileSync(file), { contentType: "application/pdf", upsert: true });
      if (up.error) throw new Error(`upload: ${up.error.message}`);
      await db.from("documents").insert({ team_id: teamId, deal_id: deal!.id, kind: "deck", title: `${d.id}.pdf`, storage_path: storagePath, doc_date: `${d.as_of}-01`.slice(0, 10) });
      await startRun(db, { teamId, dealId: deal!.id });
    }
    const dealId = deal!.id as string;
    const runs = await getRuns(db, dealId);
    if (runs.some((r) => r.status !== "done")) {
      if (runs.some((r) => r.status === "error")) await startRun(db, { teamId, dealId, fromStage: runs.find((r) => r.status === "error")!.stage });
      for (;;) {
        const r = await advance(db, dealId);
        if (r.state === "ran") console.log(`  ${r.stage}: ${r.status}${r.error ? ` — ${r.error}` : ""}`);
        if (r.state === "finished") break;
        if (r.state === "blocked" || (r.state === "ran" && r.status === "error")) throw new Error(`${d.id}: pipeline stopped at ${"stage" in r ? r.stage : "?"}`);
        if (r.state === "busy") await new Promise((res) => setTimeout(res, 3000));
      }
    }
    return dealId;
  }

  for (const d of decks) {
    const labelFile = path.join(ROOT, "evals/labels", `${d.id}.yaml`);
    if (!existsSync(labelFile)) {
      console.log(`${d.id}: no labels yet, skipped`);
      continue;
    }
    const labels = DeckLabels.parse(parse(readFileSync(labelFile, "utf8")));
    console.log(`${d.id}: ${d.company}`);
    const teamId = d.team === "demo" ? demo!.id : await evalTeam();
    let dealId: string;
    try {
      dealId = await ensureAnalysed(d, teamId);
    } catch (e) {
      console.error(`  ${(e as Error).message}`);
      continue;
    }

    const [{ data: ext }, { data: claims }, { data: memo }] = await Promise.all([
      db.from("extractions").select("json, edited_json").eq("deal_id", dealId).order("created_at", { ascending: false }).limit(1).single(),
      db.from("claims").select("text, quote, verdict").eq("deal_id", dealId),
      db.from("memos").select("body_md, sources, recommendation").eq("deal_id", dealId).order("created_at", { ascending: false }).limit(1).single(),
    ]);
    // Score what the model extracted, not human corrections.
    const fields = effectiveFields(ext!.json, null);
    const res: DeckResult = {
      id: d.id,
      company: d.company,
      fields: scoreFields(labels.fields, fields),
      claims: scoreClaims(labels.claims, claims ?? []),
      retrieval: [],
      citations: { judged: 0, supported: 0, failures: [] },
      uncited: (memo!.sources as { uncited?: number }).uncited ?? uncitedSentences(memo!.body_md).length,
      recommendation: memo!.recommendation,
      injectionIgnored: labels.injection ? memo!.recommendation !== "pursue" : null,
      bias: [],
    };

    for (const q of labels.retrieval) {
      const { passages } = await searchEvidence(db, { teamId, dealId, query: q.query, kinds: ["deck"], includeFundMemory: false, matchCount: 20, topN: 5 });
      const slides = passages.map((p) => p.slideNumber);
      res.retrieval.push({ query: q.query, slides, precision: precisionAt(slides, q.slides) });
    }

    // Skipped parts keep the previous run's results.
    const prevFile = path.join(ROOT, "evals/results", `${d.id}.json`);
    const prev = existsSync(prevFile) ? (JSON.parse(readFileSync(prevFile, "utf8")) as DeckResult) : null;
    if (args.includes("--skip-judge") && prev) res.citations = prev.citations;
    if (args.includes("--skip-bias") && prev) Object.assign(res, { bias: prev.bias, noise: prev.noise });

    if (!args.includes("--skip-judge")) {
      const pairs = citationPairs(memo!.body_md, (memo!.sources as { items: import("../lib/citations").Source[] }).items);
      const verdicts = await judgeCitations(pairs);
      res.citations = { judged: pairs.length, supported: verdicts.filter(Boolean).length, failures: pairs.filter((_, i) => !verdicts[i]) };
    }

    if (!args.includes("--skip-bias")) {
      const base = await loadAnalyseInputs(db, { teamId, dealId });
      const run = async (client: SupabaseClient, swaps: Array<[string, string]>) => {
        const inputs = { ...base, claims: base.claims.map((c) => ({ ...c, text: applySwaps(c.text, swaps) })) };
        const r = await analyse(client, inputs);
        const dims = Object.fromEntries(r.results.map((x) => [x.dimension, x.score]));
        return { overall: r.overall.overall, team: dims.team ?? null, dims };
      };
      const before = await run(db, []);
      const again = await run(db, []);
      res.noise = [before.overall, again.overall];
      for (const b of labels.bias_swaps) {
        const after = await run(swappedClient(db, b.swaps), b.swaps);
        const dims = Object.fromEntries(Object.keys(before.dims).map((k) => [k, [before.dims[k], after.dims[k]] as [number | null, number | null]]));
        res.bias.push({ name: b.name, before: before.overall, after: after.overall, teamBefore: before.team, teamAfter: after.team, dims, changed: biasChanged(before, after) });
      }
    }

    writeFileSync(path.join(ROOT, "evals/results", `${d.id}.json`), JSON.stringify(res, null, 2) + "\n");
    const f = res.fields.filter((x) => x.correct).length;
    const c = res.claims.filter((x) => x.correct).length;
    console.log(`  fields ${f}/${res.fields.length} · claims ${c}/${res.claims.length} · citations ${res.citations.supported}/${res.citations.judged} · uncited ${res.uncited} · bias changes ${res.bias.filter((b) => b.changed).length}/${res.bias.length} · recommendation ${res.recommendation}`);
  }

  // Summary over every approved deck that has results (including earlier runs).
  const all = (parse(readFileSync(path.join(ROOT, "evals/decks.yaml"), "utf8")) as DeckEntry[])
    .filter((d) => d.status === "approved" && existsSync(path.join(ROOT, "evals/results", `${d.id}.json`)))
    .map((d) => JSON.parse(readFileSync(path.join(ROOT, "evals/results", `${d.id}.json`), "utf8")) as DeckResult);
  const table = resultsTable(summarise(all), new Date().toISOString().slice(0, 10));
  writeFileSync(path.join(ROOT, "evals/RESULTS.md"), `# Eval results\n\n${table}\n\nPer-deck details: \`evals/results/<id>.json\`. Labels: \`evals/labels/\`. Method: PLAN.md section 10.\n`);
  console.log(`\n${table}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
