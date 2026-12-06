import Link from "next/link";
import { QuotaBanner } from "@/components/quota-banner";
import { ArrowRight, FolderOpen, Plus } from "lucide-react";
import { FadeIn } from "@/components/motion";
import { RecommendationBadge } from "@/components/verdict";
import { Button } from "@/components/ui/button";
import { redirect } from "next/navigation";
import { canWrite, getUserContext, listDeals, UPLOAD_STALE_MS, type DealRow } from "@/lib/access";

export const dynamic = "force-dynamic";

const stale = (d: DealRow) => d.status === "uploading" && Date.now() - new Date(d.created_at).getTime() > UPLOAD_STALE_MS;

export default async function DealsPage() {
  const ctx = await getUserContext();
  if (!ctx) redirect("/login?next=/deals");
  const deals = await listDeals(ctx);
  const writable = canWrite(ctx.team.role);
  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-6 px-4 py-10">
      <FadeIn className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-3xl font-semibold tracking-tight">Deals</h1>
          <p className="text-sm text-muted-foreground">
            {ctx.team.is_demo ? `Demo fund: ${ctx.team.name} (synthetic data, read-only).` : ctx.team.name}
          </p>
        </div>
        {writable && (
          <Button asChild className="shadow-md shadow-primary/20">
            <Link href="/deals/new">
              <Plus className="size-4" aria-hidden /> Analyse a deck
            </Link>
          </Button>
        )}
      </FadeIn>
      <QuotaBanner ctx={ctx} />
      {deals.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed bg-card/50 px-6 py-14 text-center text-sm text-muted-foreground">
          <span className="mb-1 grid size-10 place-items-center rounded-full bg-ink-soft text-primary">
            <FolderOpen className="size-5" aria-hidden />
          </span>
          <p className="font-medium text-foreground">No deals yet</p>
          {writable ? <p>Upload a pitch deck to get a cited first-pass memo in a few minutes.</p> : null}
          {ctx.teams.some((t) => t.is_demo && t.id !== ctx.team.id) ? <p>To see a finished example, switch to the demo fund in the header.</p> : null}
          {writable && (
            <Button asChild size="sm" className="mt-2">
              <Link href="/deals/new">Analyse your first deck</Link>
            </Button>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {deals.map((d, i) => (
            <FadeIn key={d.id} style={{ animationDelay: `${0.05 + i * 0.06}s` }}>
              <Link
                href={`/deals/${d.id}`}
                className="group flex items-center justify-between gap-4 rounded-xl border bg-card px-4 py-4 shadow-sm transition-all hover:-translate-y-px hover:border-primary/30 hover:shadow-md sm:px-5"
              >
                <div className="flex min-w-0 items-center gap-4">
                  <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-ink-soft font-semibold text-primary" aria-hidden>
                    {d.company_name.slice(0, 1)}
                  </span>
                  <div className="flex min-w-0 flex-col">
                    <span className="truncate font-semibold tracking-tight">{d.company_name}</span>
                    <span className="truncate text-sm text-muted-foreground">{[d.sector, d.stage, d.geography].filter(Boolean).join(" · ") || "Details appear once the deck is read"}</span>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  {d.recommendation ? (
                    <RecommendationBadge value={d.recommendation} size="sm" />
                  ) : (
                    <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{stale(d) ? "upload failed" : d.status}</span>
                  )}
                  <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" aria-hidden />
                </div>
              </Link>
            </FadeIn>
          ))}
        </div>
      )}
    </main>
  );
}
