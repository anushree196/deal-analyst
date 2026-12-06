import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, ArrowLeft, Download, FileQuestion, FileText, Globe, Hash, History, MessagesSquare, Printer, Quote } from "lucide-react";
import { NumbersTable, type NumberRow } from "@/components/numbers-table";
import { DealChat, type ChatMessage } from "@/components/deal-chat";
import { EmptyState } from "@/components/empty-state";
import { FadeIn } from "@/components/motion";
import { RecommendationBadge, VERDICT_BORDER, VerdictBadge } from "@/components/verdict";
import { MemoView } from "@/components/memo-view";
import { QuotaBanner } from "@/components/quota-banner";
import { ScoresView, type ScoreRow } from "@/components/scores-view";
import { ProgressSteps, type StepRun } from "@/components/progress-steps";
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
import type { MemoSources, Recommendation } from "@/lib/schemas/memo";
import type { OverallDetail } from "@/lib/schemas/analysis";

export const dynamic = "force-dynamic";

type WebMeta = { title: string; url: string; topic: Topic; published: string | null };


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

  const overall = ((scoreRows.data ?? []) as ScoreRow[]).find((r) => r.dimension === "overall")?.sources as OverallDetail | undefined;
  const counts = { contradicted: 0, unverifiable: 0, supported: 0 } as Record<string, number>;
  for (const c of claimList) if (c.verdict && c.verdict in counts) counts[c.verdict]++;
  const meta = [deal.sector, deal.stage, deal.geography].filter(Boolean).join(" · ");

  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8">
      <FadeIn className="flex flex-col gap-4">
        <Link href="/deals" className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground">
          <ArrowLeft className="size-3.5" aria-hidden /> Deals
        </Link>
        <div className="flex flex-col gap-4 rounded-2xl border bg-card p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div className="flex min-w-0 items-center gap-4">
            <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-ink-soft text-lg font-semibold text-primary" aria-hidden>
              {deal.company_name.slice(0, 1)}
            </span>
            <div className="min-w-0">
              <h1 className="truncate text-2xl font-semibold tracking-tight sm:text-3xl">{deal.company_name}</h1>
              <p className="mt-0.5 text-sm text-muted-foreground">
                {meta || "Details appear once the deck is read"}
                {deal.status !== "analysed" && deal.status !== "done" ? <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-xs">{deal.status}</span> : null}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            {overall?.overall != null && (
              <div>
                <p className="text-[0.65rem] tracking-wide text-muted-foreground uppercase">Overall{overall.thesis ? ` · ${overall.thesis}` : ""}</p>
                <p className="tabular text-2xl font-semibold">
                  {overall.overall}
                  <span className="text-sm font-normal text-muted-foreground"> / 5</span>
                </p>
              </div>
            )}
            {claimList.length > 0 && (
              <div>
                <p className="text-[0.65rem] tracking-wide text-muted-foreground uppercase">Claims</p>
                <p className="tabular flex items-center gap-2 text-sm">
                  <span className="font-semibold text-contradicted">{counts.contradicted}</span> contradicted
                  <span className="text-border">|</span>
                  <span className="font-semibold">{claimList.length}</span> checked
                </p>
              </div>
            )}
            {memo?.recommendation && <RecommendationBadge value={memo.recommendation} suffix="· for human review" />}
          </div>
        </div>
      </FadeIn>

      <ProgressSteps
        dealId={id}
        stages={STAGES.map(({ name, label }) => ({ name, label }))}
        initialRuns={runs.map(({ stage, status, error }) => ({ stage, status, error }) as StepRun)}
        canRetry={writable}
      />

      <Tabs defaultValue={memo ? "memo" : "numbers"}>
        <div className="sticky top-[53px] z-30 -mx-4 border-b bg-background/85 px-4 backdrop-blur-md">
          <TabsList variant="line" className="h-11 max-w-full justify-start gap-1 overflow-x-auto">
            {[
              ["memo", "Memo", null],
              ["scores", "Scores", null],
              ["claims", "Claims", claimList.length || null],
              ["numbers", "Numbers", null],
              ["evidence", "Evidence", web.length || null],
              ["chat", "Chat", null],
            ].map(([value, label, n]) => (
              <TabsTrigger key={value as string} value={value as string} className="flex-none px-3 after:bg-primary data-[state=active]:text-primary">
                {label as string}
                {n ? <span className="tabular rounded-full bg-muted px-1.5 text-[0.65rem] font-medium text-muted-foreground">{n as number}</span> : null}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>

        <TabsContent value="memo" className="pt-4">
          {memo ? (
            <div className="grid gap-6 lg:grid-cols-[1fr_17rem]">
              <div className="min-w-0 rounded-2xl border bg-card p-5 shadow-sm sm:p-10">
                {memo.sources.warnings?.length > 0 && (
                  <div className="mb-6 rounded-lg border border-caution/30 bg-caution-soft p-3 text-sm text-foreground">
                    <p className="flex items-center gap-2 font-medium text-caution">
                      <AlertTriangle className="size-4" aria-hidden /> Citation check
                    </p>
                    <ul className="mt-1 list-disc pl-6">
                      {memo.sources.warnings.map((w) => (
                        <li key={w}>{w}</li>
                      ))}
                    </ul>
                  </div>
                )}
                <MemoView body={memo.body_md} sources={memo.sources.items.filter((s) => memoCited.has(s.id))} />
              </div>
              <aside className="flex flex-col gap-3 lg:sticky lg:top-28 lg:self-start">
                <div className="rounded-xl border bg-card p-4 text-sm shadow-sm">
                  <p className="text-[0.65rem] font-medium tracking-wide text-muted-foreground uppercase">At a glance</p>
                  <dl className="mt-3 flex flex-col gap-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-muted-foreground">Recommendation</dt>
                      <dd>
                        <RecommendationBadge value={memo.recommendation} size="sm" />
                      </dd>
                    </div>
                    {overall?.overall != null && (
                      <div className="flex items-center justify-between gap-2">
                        <dt className="text-muted-foreground">Overall</dt>
                        <dd className="tabular font-medium">{overall.overall} / 5</dd>
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-muted-foreground">Sources cited</dt>
                      <dd className="tabular font-medium">{memoCited.size}</dd>
                    </div>
                    {(["contradicted", "unverifiable", "supported"] as const).map((v) => (
                      <div key={v} className="flex items-center justify-between gap-2">
                        <dt>
                          <VerdictBadge verdict={v} />
                        </dt>
                        <dd className="tabular font-medium">{counts[v]}</dd>
                      </div>
                    ))}
                  </dl>
                  <p className="mt-3 border-t pt-3 text-xs text-muted-foreground">Written {memo.created_at.slice(0, 10)}. A first pass for human review.</p>
                </div>
                <div className="flex gap-2">
                  <Button asChild size="sm" variant="outline" className="flex-1 bg-card">
                    <a href={`/api/deals/${id}/memo`} download>
                      <Download className="size-3.5" aria-hidden /> Download .md
                    </a>
                  </Button>
                  <Button asChild size="sm" variant="outline" className="flex-1 bg-card">
                    <Link href={`/deals/${id}/print`}>
                      <Printer className="size-3.5" aria-hidden /> Print / PDF
                    </Link>
                  </Button>
                </div>
              </aside>
            </div>
          ) : (
            <EmptyState icon={FileText} title="The memo is on its way" body="It appears here once every step above is complete, with a source for each factual sentence." />
          )}
        </TabsContent>

        <TabsContent value="scores" className="pt-4">
          <ScoresView rows={(scoreRows.data ?? []) as ScoreRow[]} />
        </TabsContent>

        <TabsContent value="claims" className="flex flex-col gap-4 pt-4">
          {claimList.length ? (
            <>
              <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <span>{claimList.length} claims from the deck, most serious first:</span>
                {(["contradicted", "unverifiable", "supported"] as const).map((v) => (
                  <span key={v} className="flex items-center gap-1">
                    <VerdictBadge verdict={v} /> <span className="tabular font-medium text-foreground">{counts[v]}</span>
                  </span>
                ))}
              </div>
              <ul className="flex flex-col gap-3">
                {claimList.map((c) => (
                  <li key={c.id} className={`rounded-xl border border-l-4 bg-card p-4 shadow-sm ${VERDICT_BORDER[c.verdict ?? ""] ?? ""}`}>
                    <div className="flex flex-wrap items-center gap-2">
                      <VerdictBadge verdict={c.verdict} />
                      <span className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs text-muted-foreground">
                        <Hash className="size-3" aria-hidden />
                        Slide {c.slide}
                      </span>
                      <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{c.category}</span>
                    </div>
                    <p className="mt-2.5 font-medium">{c.text}</p>
                    <p className="mt-1.5 flex gap-1.5 text-sm text-muted-foreground">
                      <Quote className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                      <span className="font-serif italic">{c.quote}</span>
                    </p>
                    {c.rationale && <p className="mt-2 text-sm leading-6">{c.rationale}</p>}
                    {(c.evidence as EvidenceItem[] | null)?.length ? (
                      <ul className="mt-3 flex flex-col gap-1 border-t pt-2 text-sm">
                        {(c.evidence as EvidenceItem[]).map((e, k) => (
                          <li key={k} className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
                            {e.url ? <Globe className="size-3.5 shrink-0" aria-hidden /> : <FileText className="size-3.5 shrink-0" aria-hidden />}
                            {e.url ? (
                              <a href={safeUrl(e.url)} target="_blank" rel="noopener noreferrer nofollow" className="truncate underline-offset-2 hover:text-foreground hover:underline">
                                {e.title}
                              </a>
                            ) : (
                              <span className="truncate">{e.title}</span>
                            )}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <EmptyState icon={FileQuestion} title="No claims yet" body="Claims appear after the deck's numbers are extracted, then each one is checked against the evidence." />
          )}
        </TabsContent>

        <TabsContent value="numbers" className="flex flex-col gap-4 pt-4">
          {ext && fields ? (
            <>
              {ext.warnings.length > 0 && (
                <div className="rounded-xl border border-caution/30 bg-caution-soft p-4 text-sm">
                  <p className="flex items-center gap-2 font-medium text-caution">
                    <AlertTriangle className="size-4" aria-hidden /> Check these before relying on the numbers
                  </p>
                  <ul className="mt-2 list-disc pl-6">
                    {ext.warnings.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="overflow-hidden rounded-xl border bg-card shadow-sm">
                <NumbersTable dealId={id} fields={fields} extracted={ext.fields} editable={writable} />
              </div>
              <p className="text-xs text-muted-foreground">
                Every value comes from the deck with its slide and quote. Quotes are checked against the slide text; edited values are used in later steps.
              </p>
            </>
          ) : (
            <EmptyState icon={Hash} title="Numbers appear after the deck is read" body="Each value comes with the slide it's on and the exact quote, so you can check it in one click." />
          )}
        </TabsContent>

        <TabsContent value="evidence" className="flex flex-col gap-8 pt-4">
          {pastRow.data && (
            <section className="flex flex-col gap-3">
              <h2 className="flex items-center gap-2 text-sm font-semibold">
                <History className="size-4 text-primary" aria-hidden /> Similar past deals (fund memory)
              </h2>
              {pastDeals.length ? (
                <ul className="grid gap-3 sm:grid-cols-3">
                  {pastDeals.map((p) => (
                    <li key={p.documentId} className="flex min-w-0 flex-col gap-1.5 rounded-xl border bg-card p-4 text-sm shadow-sm">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">{p.company ?? p.title}</span>
                        {p.decision && (
                          <span className={`rounded-full px-2 py-0.5 text-[0.65rem] font-medium ${p.decision === "invested" ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>{p.decision}</span>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {p.title}
                        {p.date ? ` · ${p.date}` : ""}
                      </p>
                      {p.reason && <p className="leading-6">{p.reason}</p>}
                      <p className="line-clamp-3 text-muted-foreground">{p.passage.replace(/^#+\s.*\n+/, "")}</p>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState icon={History} title="No past memos in fund memory yet" body={<><Link href="/fund" className="underline">Add some</Link> to compare new deals with your history.</>} />
              )}
            </section>
          )}
          {web.length ? (
            <>
              {TOPICS.map((topic) => {
                const list = web.filter((w) => w.topic === topic);
                if (!list.length) return null;
                return (
                  <section key={topic} className="flex flex-col gap-3">
                    <h2 className="flex items-center gap-2 text-sm font-semibold capitalize">
                      <Globe className="size-4 text-primary" aria-hidden /> {topic}
                      <span className="tabular rounded-full bg-muted px-1.5 text-[0.65rem] font-medium text-muted-foreground">{list.length}</span>
                    </h2>
                    <ul className="grid gap-2 md:grid-cols-2">
                      {list.map((w) => (
                        <li key={w.id} className="min-w-0 rounded-xl border bg-card p-3.5 text-sm shadow-sm transition-shadow hover:shadow-md">
                          <a href={safeUrl(w.url)} target="_blank" rel="noopener noreferrer nofollow" className="font-medium break-words hover:text-primary hover:underline">
                            {w.title}
                          </a>
                          <p className="mt-0.5 truncate text-xs text-muted-foreground">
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
            <EmptyState icon={Globe} title="Web evidence appears here after research" body="Market, competitor and founder pages, saved so every citation stays checkable." />
          )}
        </TabsContent>
        <TabsContent value="chat" className="flex flex-col gap-3 pt-4">
          <div className="mx-auto flex w-full max-w-3xl flex-col gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <MessagesSquare className="size-4 text-primary" aria-hidden /> Ask about {deal.company_name}
            </div>
            <QuotaBanner ctx={ctx} />
            <DealChat dealId={id} initial={chat} saved={!ctx.demoViewer} limitNote="" />
          </div>
        </TabsContent>
      </Tabs>
    </main>
  );
}
