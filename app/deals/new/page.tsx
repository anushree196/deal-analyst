import Link from "next/link";
import { UploadForm } from "@/components/upload-form";
import { canEdit } from "@/lib/access";

export const dynamic = "force-dynamic";

export default function NewDealPage() {
  const enabled = canEdit() || Boolean(process.env.UPLOAD_CODE);
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-6 px-4 py-8">
      <Link href="/deals" className="text-sm text-muted-foreground hover:underline">
        ← Deals
      </Link>
      <h1 className="text-3xl font-semibold tracking-tight">Analyse a deck</h1>
      <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100">
        <p>
          <strong>Privacy:</strong> this free demo uses Google&apos;s free Gemini tier, which may use inputs to improve Google products. Don&apos;t upload confidential decks.
          Until sign-in arrives, uploaded decks and their memos are visible to everyone on the demo.
        </p>
      </div>
      {enabled ? (
        <UploadForm needsCode={!canEdit()} />
      ) : (
        <p className="text-muted-foreground">Uploads are switched off on the public demo. Explore the analysed deals instead.</p>
      )}
      <p className="text-xs text-muted-foreground">Reading, research, claim checking and the memo take about 2–4 minutes. Keep the deal page open while it runs.</p>
    </main>
  );
}
