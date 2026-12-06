import Link from "next/link";
import { QuotaBanner } from "@/components/quota-banner";
import { UploadForm } from "@/components/upload-form";
import { redirect } from "next/navigation";
import { canWrite, getUserContext } from "@/lib/access";
import { deckLimits } from "@/lib/quota";

export const dynamic = "force-dynamic";

export default async function NewDealPage() {
  const ctx = await getUserContext();
  if (!ctx) redirect("/login?next=/deals/new");
  const enabled = canWrite(ctx.team.role);
  const { perUser } = deckLimits();
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-6 px-4 py-8">
      <Link href="/deals" className="text-sm text-muted-foreground hover:underline">
        ← Deals
      </Link>
      <h1 className="text-3xl font-semibold tracking-tight">Analyse a deck</h1>
      <QuotaBanner ctx={ctx} />
      <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100">
        <p>
          <strong>Privacy:</strong> this free demo uses Google&apos;s free Gemini tier, which may use inputs to improve Google products. Don&apos;t upload confidential decks.
          Decks and memos are visible only to members of your workspace ({ctx.team.name}). Free limit: {perUser} decks per day.
        </p>
      </div>
      {enabled ? (
        <UploadForm />
      ) : (
        <p className="text-muted-foreground">
          {ctx.team.name} is read-only for you. {ctx.demoViewer ? "Sign in with your email to analyse your own decks." : "Switch to your own workspace in the header to analyse a deck."}
        </p>
      )}
      <p className="text-xs text-muted-foreground">Reading, research, claim checking and the memo take about 2–4 minutes. Keep the deal page open while it runs.</p>
    </main>
  );
}
