import Link from "next/link";
import { redirect } from "next/navigation";
import { QuotaBanner } from "@/components/quota-banner";
import { Badge } from "@/components/ui/badge";
import { getUserContext } from "@/lib/access";
import { describeAudit, listAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

const fmt = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

export default async function ActivityPage() {
  const ctx = await getUserContext();
  if (!ctx) redirect("/login?next=/activity");
  const { rows, deals } = await listAudit(ctx.client, ctx.team.id);

  return (
    <main className="rise-in mx-auto flex max-w-5xl flex-col gap-6 px-4 py-8">
      <div className="flex flex-col gap-1">
        <Link href="/deals" className="text-sm text-muted-foreground hover:underline">
          ← Deals
        </Link>
        <h1 className="text-3xl font-semibold tracking-tight">Activity</h1>
        <p className="text-muted-foreground">
          {ctx.team.name}: every upload, analysis, edit, export and question in this workspace (latest 100). The log can&apos;t be edited or deleted.
        </p>
      </div>
      <QuotaBanner ctx={ctx} />
      {rows.length ? (
        <ol className="divide-y overflow-hidden rounded-xl border bg-card shadow-sm">
          {rows.map((r) => {
            const a = describeAudit(r, ctx.user.id, deals, ctx.demoViewer);
            return (
              <li key={r.id} className="flex flex-col gap-1 px-3 py-2 text-sm sm:flex-row sm:items-baseline sm:gap-3">
                <time className="shrink-0 text-xs text-muted-foreground tabular-nums sm:w-40" dateTime={r.created_at}>
                  {fmt.format(new Date(r.created_at))} UTC
                </time>
                <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                  <span className="text-muted-foreground">{a.who}</span>
                  <span className="font-medium">{a.what}</span>
                  {a.deal && a.dealId && (
                    <Link href={`/deals/${a.dealId}`} className="underline-offset-2 hover:underline">
                      {a.deal}
                    </Link>
                  )}
                  {r.action === "analysis.error" && <Badge variant="destructive">error</Badge>}
                  {a.detail && <span className="break-all text-xs text-muted-foreground">{a.detail}</span>}
                </div>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="text-sm text-muted-foreground">Nothing yet. Upload a deck to get started.</p>
      )}
    </main>
  );
}
