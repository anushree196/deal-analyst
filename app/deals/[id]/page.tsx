import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle } from "lucide-react";
import { NumbersTable, type NumberRow } from "@/components/numbers-table";
import { ProgressSteps, type StepRun } from "@/components/progress-steps";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AccessError, canEdit, dealAccess } from "@/lib/access";
import { effectiveFields } from "@/lib/pipeline/extract";
import { hostOf, TOPICS, type Topic } from "@/lib/pipeline/research";
import { getRuns, STAGES } from "@/lib/pipeline/runner";
import type { CheckedExtraction, CheckedField, FieldKey } from "@/lib/schemas/deal";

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
  const { client, deal } = access;

  const [runs, extraction, claims, pages] = await Promise.all([
    getRuns(client, id),
    client.from("extractions").select("json, edited_json, created_at").eq("deal_id", id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    client.from("claims").select("id, text, category, slide, quote, verdict").eq("deal_id", id).order("slide"),
    // The first chunk of each saved web page carries its title, URL and research topic.
    client.from("chunks").select("document_id, metadata").eq("deal_id", id).eq("kind", "web_page").eq("char_start", 0),
  ]);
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
        </div>
        <p className="text-muted-foreground">{[deal.sector, deal.stage, deal.geography].filter(Boolean).join(" · ")}</p>
      </div>

      <ProgressSteps
        dealId={id}
        stages={STAGES.map(({ name, label }) => ({ name, label }))}
        initialRuns={runs.map(({ stage, status, error }) => ({ stage, status, error }) as StepRun)}
        canRetry={canEdit()}
      />

      <Tabs defaultValue="numbers">
        <TabsList>
          <TabsTrigger value="memo">Memo</TabsTrigger>
          <TabsTrigger value="claims">Claims</TabsTrigger>
          <TabsTrigger value="numbers">Numbers</TabsTrigger>
          <TabsTrigger value="evidence">Evidence</TabsTrigger>
          <TabsTrigger value="chat">Chat</TabsTrigger>
        </TabsList>

        <TabsContent value="memo" className="pt-4 text-muted-foreground">
          The memo appears here once the analysis is complete.
        </TabsContent>

        <TabsContent value="claims" className="pt-4">
          {claims.data?.length ? (
            <ul className="flex flex-col gap-3">
              {claims.data.map((c) => (
                <li key={c.id} className="rounded-lg border p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">S{c.slide}</Badge>
                    <Badge variant="secondary">{c.category}</Badge>
                    <Badge variant="outline">{c.verdict ?? "not checked yet"}</Badge>
                  </div>
                  <p className="mt-2">{c.text}</p>
                  <p className="mt-1 text-sm text-muted-foreground">“{c.quote}”</p>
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
              <NumbersTable dealId={id} fields={fields} extracted={ext.fields} editable={canEdit()} />
              <p className="text-xs text-muted-foreground">
                Every value comes from the deck with its slide and quote. Quotes are checked against the slide text; edited values are used in later steps.
              </p>
            </>
          ) : (
            <p className="text-muted-foreground">Numbers appear after the deck is read.</p>
          )}
        </TabsContent>

        <TabsContent value="evidence" className="flex flex-col gap-6 pt-4">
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
                          <a href={w.url} target="_blank" rel="noopener noreferrer nofollow" className="font-medium break-words hover:underline">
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
        <TabsContent value="chat" className="pt-4 text-muted-foreground">
          Follow-up questions arrive in a later step.
        </TabsContent>
      </Tabs>
    </main>
  );
}
