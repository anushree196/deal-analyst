import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { canEdit, listDeals, UPLOAD_STALE_MS, type DealRow } from "@/lib/access";
import { RECOMMENDATION_LABELS, type Recommendation } from "@/lib/schemas/memo";

export const dynamic = "force-dynamic";

const stale = (d: DealRow) => d.status === "uploading" && Date.now() - new Date(d.created_at).getTime() > UPLOAD_STALE_MS;

export default async function DealsPage() {
  const deals = await listDeals();
  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-6 px-4 py-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">Deals</h1>
          <p className="text-sm text-muted-foreground">Demo fund: Northbeam Seed (synthetic data).</p>
        </div>
        {(canEdit() || process.env.UPLOAD_CODE) && (
          <Button asChild>
            <Link href="/deals/new">Analyse a deck</Link>
          </Button>
        )}
      </div>
      {deals.length === 0 ? (
        <p className="text-muted-foreground">No deals yet.</p>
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
