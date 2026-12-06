import Link from "next/link";
import { QuotaBanner } from "@/components/quota-banner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { redirect } from "next/navigation";
import { canWrite, getUserContext, listDeals, UPLOAD_STALE_MS, type DealRow } from "@/lib/access";
import { RECOMMENDATION_LABELS, type Recommendation } from "@/lib/schemas/memo";

export const dynamic = "force-dynamic";

const stale = (d: DealRow) => d.status === "uploading" && Date.now() - new Date(d.created_at).getTime() > UPLOAD_STALE_MS;

export default async function DealsPage() {
  const ctx = await getUserContext();
  if (!ctx) redirect("/login?next=/deals");
  const deals = await listDeals(ctx);
  const writable = canWrite(ctx.team.role);
  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-6 px-4 py-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">Deals</h1>
          <p className="text-sm text-muted-foreground">
            {ctx.team.is_demo ? `Demo fund: ${ctx.team.name} (synthetic data, read-only).` : ctx.team.name}
          </p>
        </div>
        {writable && (
          <Button asChild>
            <Link href="/deals/new">Analyse a deck</Link>
          </Button>
        )}
      </div>
      <QuotaBanner ctx={ctx} />
      {deals.length === 0 ? (
        <div className="flex flex-col gap-2 rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
          <p>No deals yet.</p>
          {writable ? <p>Upload a pitch deck to get a cited first-pass memo in a few minutes.</p> : null}
          {ctx.teams.some((t) => t.is_demo && t.id !== ctx.team.id) ? <p>To see a finished example, switch to the demo fund in the header.</p> : null}
        </div>
      ) : (
        <ul className="divide-y rounded-lg border">
          {deals.map((d) => (
            <li key={d.id}>
              <Link href={`/deals/${d.id}`} className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-muted/50">
                <div className="flex flex-col">
                  <span className="font-medium">{d.company_name}</span>
                  <span className="text-sm text-muted-foreground">{[d.sector, d.stage, d.geography].filter(Boolean).join(" · ")}</span>
                </div>
                <Badge variant="secondary">{d.recommendation ? RECOMMENDATION_LABELS[d.recommendation as Recommendation] : stale(d) ? "upload failed" : d.status}</Badge>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
