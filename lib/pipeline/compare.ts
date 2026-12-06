// Stage — PAST DEALS. Finds the fund's most similar past memos / IC notes for this deal
// (hybrid search over fund memory, no LLM call) and stores them as analyses(dimension='past_deals').
import type { SupabaseClient } from "@supabase/supabase-js";
import { similarityQuery, similarPastDeals, type SimilarDeal } from "../fund";
import type { CheckedExtraction } from "../schemas/deal";

export const PAST_DEALS = "past_deals";

export async function runCompare(client: SupabaseClient, input: { teamId: string; dealId: string }): Promise<SimilarDeal[]> {
  const [{ data: deal }, { data: ext }] = await Promise.all([
    client.from("deals").select("company_name, sector, stage, geography").eq("id", input.dealId).single(),
    client.from("extractions").select("json").eq("deal_id", input.dealId).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const f = (ext?.json as CheckedExtraction | undefined)?.fields;
  const query = similarityQuery({
    one_liner: f?.one_liner?.value_text,
    sector: f?.sector?.value_text ?? deal?.sector,
    geography: f?.geography?.value_text ?? deal?.geography,
  });
  const similar = query ? await similarPastDeals(client, { teamId: input.teamId, query, limit: 3, excludeCompany: deal?.company_name }) : [];

  await client.from("analyses").delete().eq("deal_id", input.dealId).eq("dimension", PAST_DEALS);
  const { error } = await client.from("analyses").insert({
    deal_id: input.dealId,
    team_id: input.teamId,
    dimension: PAST_DEALS,
    score: null,
    confidence: similar.length ? "medium" : "low",
    summary_md: similar.length ? null : "No past memos in fund memory yet.",
    sources: similar,
  });
  if (error) throw new Error(`saving past deals failed: ${error.message}`);
  return similar;
}
