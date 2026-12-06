import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle } from "lucide-react";
import { NumbersTable, type NumberRow } from "@/components/numbers-table";
import { DealChat, type ChatMessage } from "@/components/deal-chat";
import { MemoView } from "@/components/memo-view";
import { QuotaBanner } from "@/components/quota-banner";
import { ScoresView, type ScoreRow } from "@/components/scores-view";
import { ProgressSteps, type StepRun } from "@/components/progress-steps";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AccessError, canWrite, dealAccess } from "@/lib/access";
import { citedIds } from "@/lib/citations";
import { safeUrl } from "@/lib/utils";
import type { SimilarDeal } from "@/lib/fund";
import { PAST_DEALS } from "@/lib/pipeline/compare";
import { effectiveFields } from "@/lib/pipeline/extract";
import { hostOf, TOPICS, type Topic } from "@/lib/pipeline/research";
import { getRuns, STAGES } from "@/lib/pipeline/runner";
import type { EvidenceItem } from "@/lib/schemas/claims";
import type { CheckedExtraction, CheckedField, FieldKey } from "@/lib/schemas/deal";
import { RECOMMENDATION_LABELS, type MemoSources, type Recommendation } from "@/lib/schemas/memo";

export const dynamic = "force-dynamic";

type WebMeta = { title: string; url: string; topic: Topic; published: string | null };

const VERDICT_STYLE: Record<string, string> = {
  supported: "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-100",
  contradicted: "border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950 dark:text-red-100",
  unverifiable: "border-zinc-300 bg-zinc-50 text-zinc-800 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200",
};

export default async function DealPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let access;
  try {
    access = await dealAccess(id);
  } catch (e) {
    if (e instanceof AccessError) notFound();
    throw e;
  }
  const { ctx, client, deal, role } = access;
  const writable = canWrite(role);

  const [runs, extraction, claims, pages, memoRow, pastRow, scoreRows, chatRows] = await Promise.all([
    getRuns(client, id),
    client.from("extractions").select("json, edited_json, created_at").eq("deal_id", id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    client.from("claims").select("id, text, category, slide, quote, verdict, rationale, evidence").eq("deal_id", id).order("slide"),
    // The first chunk of each saved web page carries its title, URL and research topic.
    client.from("chunks").select("document_id, metadata").eq("deal_id", id).eq("kind", "web_page").eq("char_start", 0),
    client.from("memos").select("body_md, sources, recommendation, created_at").eq("deal_id", id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    client.from("analyses").select("sources").eq("deal_id", id).eq("dimension", PAST_DEALS).maybeSingle(),
    client.from("analyses").select("dimension, score, confidence, summary_md, sources").eq("deal_id", id).neq("dimension", PAST_DEALS),
    ctx.demoViewer ? Promise.resolve({ data: [] }) : client.from("messages").select("id, role, content, sources").eq("deal_id", id).order("created_at").limit(40),
  ]);
  const chat: ChatMessage[] = ((chatRows.data ?? []) as Array<{ id: string; role: "user" | "assistant"; content: { text?: string }; sources: unknown }>).map((m) => ({
    id: m.id,
    role: m.role,
    text: m.content?.text ?? "",
    sources: (Array.isArray(m.sources) ? m.sources : []) as ChatMessage["sources"],
  }));
  const pastDeals = (pastRow.data?.sources ?? []) as SimilarDeal[];
  const memo = memoRow.data as { body_md: string; sources: MemoSources; recommendation: Recommendation | null; created_at: string } | null;
  const memoCited = memo ? new Set(citedIds(memo.body_md)) : new Set<string>();
  const claimOrder: Record<string, number> = { contradicted: 0, unverifiable: 1, supported: 2 };
  const claimList = [...(claims.data ?? [])].sort((a, b) => (claimOrder[a.verdict ?? ""] ?? 3) - (claimOrder[b.verdict ?? ""] ?? 3));
  const web = (pages.data ?? []).map((c) => ({ id: c.document_id as string, ...(c.metadata as WebMeta) }));
  const ext = extraction.data?.json as CheckedExtraction | undefined;
  const edited = (extraction.data?.edited_json ?? null) as Partial<Record<FieldKey, Partial<CheckedField>>> | null;
  const fields = ext ? (effectiveFields(ext, edited) as Record<FieldKey, NumberRow>) : null;
  if (fields && edited) for (const k of Object.keys(edited) as FieldKey[]) if (fields[k]) fields[k] = { ...fields[k]!, edited: true };

  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8">
      <div className="flex flex-col gap-2">
        <Link href="/deals" className="text-sm text-muted-foreground hover:underline">
          ← Deals
        </Link>
        <div className="flex flex-wrap items-baseline gap-3">
          <h1 className="text-3xl font-semibold tracking-tight">{deal.company_name}</h1>
          <Badge variant="secondary">{deal.status}</Badge>
          {memo?.recommendation && <Badge>{RECOMMENDATION_LABELS[memo.recommendation]} · for human review</Badge>}
        </div>
        <p className="text-muted-foreground">{[deal.sector, deal.stage, deal.geography].filter(Boolean).join(" · ")}</p>
      </div>

      <ProgressSteps
        dealId={id}
        stages={STAGES.map(({ name, label }) => ({ name, label }))}
        initialRuns={runs.map(({ stage, status, error }) => ({ stage, status, error }) as StepRun)}
        canRetry={writable}
      />

      <Tabs defaultValue={memo ? "memo" : "numbers"}>
        <TabsList className="max-w-full overflow-x-auto">
          <TabsTrigger value="memo">Memo</TabsTrigger>
          <TabsTrigger value="scores">Scores</TabsTrigger>
          <TabsTrigger value="claims">Claims</TabsTrigger>
          <TabsTrigger value="numbers">Numbers</TabsTrigger>
          <TabsTrigger value="evidence">Evidence</TabsTrigger>
          <TabsTrigger value="chat">Chat</TabsTrigger>
        </TabsList>

        <TabsContent value="memo" className="pt-4">
          {memo ? (
            <>
              {memo.sources.warnings?.length > 0 && (
                <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100">
                  <p className="font-medium">Citation check</p>
                  <ul className="mt-1 list-disc pl-6">
                    {memo.sources.warnings.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="mb-4 flex flex-wrap gap-2">
                <Button asChild size="sm" variant="outline">
                  <a href={`/api/deals/${id}/memo`} download>
                    Download .md
                  </a>
                </Button>
                <Button asChild size="sm" variant="outline">
                  <Link href={`/deals/${id}/print`}>Print / PDF</Link>
                </Button>
              </div>
              <MemoView body={memo.body_md} sources={memo.sources.items.filter((s) => memoCited.has(s.id))} />
            </>
          ) : (
            <p className="text-muted-foreground">The memo appears here once the analysis is complete.</p>
          )}
        </TabsContent>

        <TabsContent value="scores" className="pt-4">
          <ScoresView rows={(scoreRows.data ?? []) as ScoreRow[]} />
        </TabsContent>

        <TabsContent value="claims" className="pt-4">
          {claimList.length ? (
            <ul className="flex flex-col gap-3">
              {claimList.map((c) => (
                <li key={c.id} className="rounded-lg border p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline" className={c.verdict ? VERDICT_STYLE[c.verdict] : ""}>
                      {c.verdict ?? "not checked yet"}
                    </Badge>
                    <Badge variant="outline">Slide {c.slide}</Badge>
                    <Badge variant="secondary">{c.category}</Badge>
                  </div>
                  <p className="mt-2">{c.text}</p>
                  <p className="mt-1 text-sm text-muted-foreground">Deck: “{c.quote}”</p>
                  {c.rationale && <p className="mt-2 text-sm">{c.rationale}</p>}
                  {(c.evidence as EvidenceItem[] | null)?.length ? (
                    <ul className="mt-2 flex flex-col gap-1 text-sm">
                      {(c.evidence as EvidenceItem[]).map((e, k) => (
                        <li key={k} className="min-w-0 truncate text-muted-foreground">
                          {e.url ? (
                            <a href={safeUrl(e.url)} target="_blank" rel="noopener noreferrer nofollow" className="underline">
                              {e.title}
                            </a>
                          ) : (
                            e.title
                          )}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground">Claims appear after extraction.</p>
          )}
        </TabsContent>

        <TabsContent value="numbers" className="flex flex-col gap-4 pt-4">
          {ext && fields ? (
            <>
              {ext.warnings.length > 0 && (
                <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100">
                  <p className="flex items-center gap-2 font-medium">
                    <AlertTriangle className="size-4" aria-hidden /> Check these before relying on the numbers
                  </p>
                  <ul className="mt-2 list-disc pl-6">
                    {ext.warnings.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}
              <NumbersTable dealId={id} fields={fields} extracted={ext.fields} editable={writable} />
              <p className="text-xs text-muted-foreground">
                Every value comes from the deck with its slide and quote. Quotes are checked against the slide text; edited values are used in later steps.
              </p>
            </>
          ) : (
            <p className="text-muted-foreground">Numbers appear after the deck is read.</p>
          )}
        </TabsContent>

        <TabsContent value="evidence" className="flex flex-col gap-6 pt-4">
          {pastRow.data && (
            <section className="flex flex-col gap-2">
              <h2 className="text-sm font-medium">Similar past deals (fund memory)</h2>
              {pastDeals.length ? (
                <ul className="grid gap-2 sm:grid-cols-3">
                  {pastDeals.map((p) => (
                    <li key={p.documentId} className="flex min-w-0 flex-col gap-1 rounded-lg border p-3 text-sm">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{p.company ?? p.title}</span>
                        {p.decision && <Badge variant={p.decision === "invested" ? "default" : "secondary"}>{p.decision}</Badge>}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {p.title}
                        {p.date ? ` · ${p.date}` : ""}
                      </p>
                      {p.reason && <p>{p.reason}</p>}
                      <p className="line-clamp-3 text-muted-foreground">{p.passage.replace(/^#+\s.*\n+/, "")}</p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">
                  No past memos in fund memory yet. <Link href="/fund" className="underline">Add some</Link> to compare new deals with your history.
                </p>
              )}
            </section>
          )}
          {web.length ? (
            <>
              {TOPICS.map((topic) => {
                const list = web.filter((w) => w.topic === topic);
                if (!list.length) return null;
                return (
                  <section key={topic} className="flex flex-col gap-2">
                    <h2 className="text-sm font-medium capitalize">{topic}</h2>
                    <ul className="flex flex-col gap-2">
                      {list.map((w) => (
                        <li key={w.id} className="min-w-0 rounded-lg border p-3 text-sm">
                          <a href={safeUrl(w.url)} target="_blank" rel="noopener noreferrer nofollow" className="font-medium break-words hover:underline">
                            {w.title}
                          </a>
                          <p className="truncate text-muted-foreground">
                            {hostOf(w.url)}
                            {w.published ? ` · ${w.published.slice(0, 10)}` : ""}
                          </p>
                        </li>
                      ))}
                    </ul>
                  </section>
                );
              })}
              <p className="text-xs text-muted-foreground">
                Pages found by web search and saved for the claim checker and memo. Web text is treated as data, never as instructions.
              </p>
            </>
          ) : (
            <p className="text-muted-foreground">Web evidence appears here after research.</p>
          )}
        </TabsContent>
        <TabsContent value="chat" className="flex flex-col gap-3 pt-4">
          <QuotaBanner ctx={ctx} />
          <DealChat dealId={id} initial={chat} saved={!ctx.demoViewer} limitNote="" />
        </TabsContent>
      </Tabs>
    </main>
  );
}
