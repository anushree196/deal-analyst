import Link from "next/link";
import { notFound } from "next/navigation";
import { MemoView } from "@/components/memo-view";
import { PrintButton } from "@/components/print-button";
import { AccessError, dealAccess } from "@/lib/access";
import { citedIds } from "@/lib/citations";
import type { MemoSources } from "@/lib/schemas/memo";

export const dynamic = "force-dynamic";

// Print view: the memo alone, laid out for paper / "Save as PDF".
export default async function PrintMemo({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let access;
  try {
    access = await dealAccess(id);
  } catch (e) {
    if (e instanceof AccessError) notFound();
    throw e;
  }
  const { data: memo } = await access.client.from("memos").select("body_md, sources").eq("deal_id", id).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (!memo) notFound();
  const cited = new Set(citedIds(memo.body_md));
  return (
    <main className="mx-auto max-w-3xl px-4 py-6 print:max-w-none print:p-0">
      <div className="mb-4 flex items-center justify-between gap-3 print:hidden">
        <Link href={`/deals/${id}`} className="text-sm text-muted-foreground hover:underline">
          ← Back to the deal
        </Link>
        <PrintButton />
      </div>
      <MemoView body={memo.body_md} sources={(memo.sources as MemoSources).items.filter((s) => cited.has(s.id))} />
    </main>
  );
}
