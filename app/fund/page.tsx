import Link from "next/link";
import { redirect } from "next/navigation";
import { DeleteDocButton, FundDocForm, ThesisEditor } from "@/components/fund-forms";
import { Badge } from "@/components/ui/badge";
import { canWrite, getUserContext } from "@/lib/access";
import { getThesis, listFundDocuments } from "@/lib/fund";
import { EMPTY_THESIS, type Thesis } from "@/lib/schemas/thesis";

export const dynamic = "force-dynamic";

const KIND_LABEL: Record<string, string> = { past_memo: "Past memo", ic_note: "IC note", thesis: "Thesis" };

function ThesisSummary({ t }: { t: Thesis }) {
  const block = (title: string, items: string[]) =>
    items.length ? (
      <div>
        <p className="text-xs font-semibold tracking-wide text-primary uppercase">{title}</p>
        <ul className="list-disc space-y-1 pl-5 text-sm text-foreground/80 marker:text-primary/50">
          {items.map((i) => (
            <li key={i}>{i}</li>
          ))}
        </ul>
      </div>
    ) : null;
  return (
    <div className="flex flex-col gap-4 rounded-2xl border bg-card p-5 shadow-sm sm:p-6">
      <p className="font-serif text-lg leading-7">{t.focus}</p>
      <p className="text-sm text-muted-foreground">
        {[t.stages.join(", "), t.geographies.join(", "), t.cheque_min_usd && t.cheque_max_usd ? `$${(t.cheque_min_usd / 1000).toFixed(0)}k–$${(t.cheque_max_usd / 1000).toFixed(0)}k cheques` : null].filter(Boolean).join(" · ")}
      </p>
      <div className="grid gap-5 border-t pt-4 sm:grid-cols-3">
        {block("Must-haves", t.must_haves)}
        {block("Nice-to-haves", t.nice_to_haves)}
        {block("Red flags", t.red_flags)}
      </div>
      <p className="text-xs text-muted-foreground">
        Weights: {Object.entries(t.weights).map(([k, v]) => `${k.replace("_", " ")} ${Math.round(v * 100)}%`).join(" · ")}
      </p>
    </div>
  );
}

export default async function FundPage() {
  const ctx = await getUserContext();
  if (!ctx) redirect("/login?next=/fund");
  const writable = canWrite(ctx.team.role);
  const [thesis, docs] = await Promise.all([getThesis(ctx.client, ctx.team.id), listFundDocuments(ctx.client, ctx.team.id)]);

  return (
    <main className="rise-in mx-auto flex max-w-5xl flex-col gap-8 px-4 py-8">
      <div className="flex flex-col gap-1">
        <Link href="/deals" className="text-sm text-muted-foreground hover:underline">
          ← Deals
        </Link>
        <h1 className="text-3xl font-semibold tracking-tight">Fund memory</h1>
        <p className="text-muted-foreground">
          {ctx.team.name}: the thesis decides fit and score weights; past memos and IC notes are searched for similar deals and cited in memos.
        </p>
      </div>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Thesis</h2>
        {writable ? (
          <ThesisEditor initial={thesis?.json ?? EMPTY_THESIS} />
        ) : thesis ? (
          <ThesisSummary t={thesis.json} />
        ) : (
          <p className="text-sm text-muted-foreground">No thesis yet.</p>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Past memos and IC notes ({docs.length})</h2>
        {docs.length ? (
          <ul className="divide-y overflow-hidden rounded-xl border bg-card shadow-sm">
            {docs.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm transition-colors hover:bg-muted/40">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <Badge variant="outline">{KIND_LABEL[d.kind] ?? d.kind}</Badge>
                  <span className="truncate font-medium">{d.title}</span>
                  {d.doc_date && <span className="text-muted-foreground">{d.doc_date}</span>}
                  {d.status !== "ready" && <Badge variant="secondary">{d.status}</Badge>}
                </div>
                {writable && <DeleteDocButton id={d.id} title={d.title} />}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No documents yet. Add past investment memos or IC notes so new deals are compared with your own history.</p>
        )}
        {writable && (
          <details className="rounded-xl border bg-card p-4 shadow-sm">
            <summary className="cursor-pointer font-medium">Add a memo or note</summary>
            <div className="mt-4">
              <FundDocForm />
            </div>
          </details>
        )}
        <p className="text-xs text-muted-foreground">Text is sent to Google&apos;s free Gemini tier for embeddings. Don&apos;t add confidential documents to this free demo.</p>
      </section>
    </main>
  );
}
