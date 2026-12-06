// Pipeline as a database state machine (PLAN.md section 3): one `analysis_runs` row per stage.
// Each `advance()` call runs exactly one stage, so every request stays well under Vercel's 300 s.
// The deal page keeps calling advance until all stages are done.
import type { SupabaseClient } from "@supabase/supabase-js";
import { runErrorText } from "../errors";
import { runAnalyse } from "./analyse";
import { runClaims } from "./claims";
import { runCompare } from "./compare";
import { runExtract } from "./extract";
import { ingestDeck } from "./ingest";
import { runMemo } from "./memo";
import { runResearch } from "./research";

export interface StageContext {
  client: SupabaseClient;
  teamId: string;
  dealId: string;
}
export interface StageOutcome {
  provider?: string | null;
  calls?: number;
  note?: string;
}
type Handler = (ctx: StageContext) => Promise<StageOutcome>;

/** Read every deck uploaded for the deal that hasn't been read yet. */
async function ingestStage({ client, teamId, dealId }: StageContext): Promise<StageOutcome> {
  const { data: docs, error } = await client
    .from("documents")
    .select("id, title, storage_path, status")
    .eq("deal_id", dealId)
    .eq("kind", "deck");
  if (error) throw new Error(error.message);
  if (!docs?.length) throw new Error("Upload a pitch deck first");
  let calls = 0;
  let provider: string | null = null;
  for (const d of docs.filter((d) => d.status !== "ready")) {
    if (!d.storage_path) throw new Error(`Deck "${d.title}" has no file`);
    const { data: blob, error: dl } = await client.storage.from("uploads").download(d.storage_path);
    if (dl || !blob) throw new Error(`Could not load the deck file: ${dl?.message ?? "missing"}`);
    const r = await ingestDeck(client, {
      teamId,
      dealId,
      documentId: d.id,
      filename: d.title ?? d.storage_path.split("/").pop() ?? "deck",
      bytes: new Uint8Array(await blob.arrayBuffer()),
    });
    calls += r.calls;
    provider = r.provider ?? provider;
  }
  return { provider, calls };
}

async function extractStage(ctx: StageContext): Promise<StageOutcome> {
  const r = await runExtract(ctx.client, ctx);
  return { provider: r.provider, calls: 1, note: r.checked.warnings.length ? `${r.checked.warnings.length} warnings` : undefined };
}

async function researchStage(ctx: StageContext): Promise<StageOutcome> {
  const r = await runResearch(ctx.client, ctx);
  const credits = r.spend.tavily ? `${r.spend.tavily} Tavily credits` : "from cache";
  return { provider: r.spend.firecrawl ? "tavily+firecrawl" : "tavily", calls: r.queries, note: `${r.pages.length} pages, ${credits}` };
}

async function compareStage(ctx: StageContext): Promise<StageOutcome> {
  const r = await runCompare(ctx.client, ctx);
  return { calls: 0, note: r.length ? `${r.length} similar past deals` : "no fund memory yet" };
}

async function claimsStage(ctx: StageContext): Promise<StageOutcome> {
  const r = await runClaims(ctx.client, ctx);
  return { provider: r.provider, calls: r.calls };
}

async function analyseStage(ctx: StageContext): Promise<StageOutcome> {
  const r = await runAnalyse(ctx.client, ctx);
  return { provider: r.provider, calls: r.calls, note: r.overall.overall !== null ? `overall ${r.overall.overall}/5` : "not enough evidence for an overall score" };
}

async function memoStage(ctx: StageContext): Promise<StageOutcome> {
  const r = await runMemo(ctx.client, ctx);
  return { provider: r.provider, calls: 1, note: r.sources.warnings.length ? `${r.sources.warnings.length} citation warnings` : undefined };
}

/** Stages in order. Later sessions add analysis agents (before the memo) here. */
export const STAGES: Array<{ name: string; label: string; run: Handler }> = [
  { name: "ingest", label: "Reading the deck", run: ingestStage },
  { name: "extract", label: "Extracting numbers and claims", run: extractStage },
  { name: "research", label: "Researching the web", run: researchStage },
  { name: "compare", label: "Comparing with past deals", run: compareStage },
  { name: "claims", label: "Checking claims", run: claimsStage },
  { name: "analyse", label: "Scoring against the thesis", run: analyseStage },
  { name: "memo", label: "Writing the memo", run: memoStage },
];

const STALE_MS = 6 * 60_000; // a "running" stage older than this died with its function

export interface RunRow {
  id: string;
  stage: string;
  status: "pending" | "running" | "done" | "error";
  error: string | null;
  provider: string | null;
  calls: number;
  started_at: string | null;
  finished_at: string | null;
}

export async function getRuns(client: SupabaseClient, dealId: string): Promise<RunRow[]> {
  const { data, error } = await client
    .from("analysis_runs")
    .select("id, stage, status, error, provider, calls, started_at, finished_at")
    .eq("deal_id", dealId);
  if (error) throw new Error(error.message);
  const order = new Map(STAGES.map((s, i) => [s.name, i]));
  return ((data ?? []) as RunRow[]).sort((a, b) => (order.get(a.stage) ?? 99) - (order.get(b.stage) ?? 99));
}

/** (Re)start the pipeline: one pending row per stage, from `fromStage` on (earlier stages kept). */
export async function startRun(client: SupabaseClient, input: { teamId: string; dealId: string; fromStage?: string }) {
  const start = Math.max(0, STAGES.findIndex((s) => s.name === (input.fromStage ?? STAGES[0].name)));
  const names = STAGES.slice(start).map((s) => s.name);
  await client.from("analysis_runs").delete().eq("deal_id", input.dealId).in("stage", names);
  const { error } = await client
    .from("analysis_runs")
    .insert(names.map((stage) => ({ deal_id: input.dealId, team_id: input.teamId, stage, status: "pending" })));
  if (error) throw new Error(`could not start analysis: ${error.message}`);
  await client.from("deals").update({ status: "analysing" }).eq("id", input.dealId);
}

export type AdvanceResult =
  | { state: "ran"; stage: string; status: "done" | "error"; error?: string; next: string | null }
  | { state: "busy"; stage: string }
  | { state: "blocked"; stage: string; error: string | null }
  | { state: "finished" };

const TIMED_OUT = "This step took too long and was stopped. Retry it; it usually works the second time.";

/** Run the next pending stage, if no stage is running. */
export async function advance(client: SupabaseClient, dealId: string): Promise<AdvanceResult> {
  const runs = await getRuns(client, dealId);
  const running = runs.find((r) => r.status === "running");
  if (running) {
    const age = Date.now() - new Date(running.started_at ?? 0).getTime();
    if (age < STALE_MS) return { state: "busy", stage: running.stage };
    await client.from("analysis_runs").update({ status: "error", error: TIMED_OUT, finished_at: new Date().toISOString() }).eq("id", running.id);
    return { state: "blocked", stage: running.stage, error: TIMED_OUT };
  }
  const failed = runs.find((r) => r.status === "error");
  if (failed) return { state: "blocked", stage: failed.stage, error: failed.error };
  const next = runs.find((r) => r.status === "pending");
  if (!next) return { state: "finished" };

  // Claim it atomically: only one caller wins.
  const { data: claimed } = await client
    .from("analysis_runs")
    .update({ status: "running", started_at: new Date().toISOString(), error: null })
    .eq("id", next.id)
    .eq("status", "pending")
    .select("team_id")
    .maybeSingle();
  if (!claimed) return { state: "busy", stage: next.stage };

  const stage = STAGES.find((s) => s.name === next.stage);
  try {
    if (!stage) throw new Error(`Unknown stage ${next.stage}`);
    const out = await stage.run({ client, teamId: claimed.team_id, dealId });
    await client
      .from("analysis_runs")
      .update({ status: "done", provider: out.provider ?? null, calls: out.calls ?? 0, error: null, finished_at: new Date().toISOString() })
      .eq("id", next.id);
    const after = runs.filter((r) => r.status === "pending" && r.id !== next.id)[0]?.stage ?? null;
    if (!after) await client.from("deals").update({ status: "analysed" }).eq("id", dealId);
    return { state: "ran", stage: next.stage, status: "done", next: after };
  } catch (e) {
    const raw = (e as Error).message;
    console.error(`[pipeline] ${next.stage} failed for ${dealId}:`, raw);
    const message = runErrorText(raw);
    await client.from("analysis_runs").update({ status: "error", error: message, finished_at: new Date().toISOString() }).eq("id", next.id);
    await client.from("audit_log").insert({ team_id: claimed.team_id, user_id: null, action: "analysis.error", detail: { deal_id: dealId, stage: next.stage, error: raw.slice(0, 300) } });
    return { state: "ran", stage: next.stage, status: "error", error: message, next: null };
  }
}

/** Retry from a failed stage. */
export async function retry(client: SupabaseClient, dealId: string, stage: string) {
  const { data } = await client.from("analysis_runs").select("team_id").eq("deal_id", dealId).limit(1).maybeSingle();
  if (!data) throw new Error("No analysis to retry");
  await startRun(client, { teamId: data.team_id, dealId, fromStage: stage });
}
