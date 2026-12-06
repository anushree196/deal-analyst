import { AlertTriangle } from "lucide-react";
import type { UserContext } from "@/lib/access";
import { usageSummary } from "@/lib/quota";
import { supabaseAdmin } from "@/lib/supabase/admin";

/** Today's free-tier usage (PLAN.md 9). Turns amber when the user or the whole site hits a limit. */
export async function QuotaBanner({ ctx }: { ctx: UserContext }) {
  const u = await usageSummary(supabaseAdmin(), ctx.user.id, ctx.demoViewer);
  const siteDecksOut = u.decks.siteUsed >= u.decks.siteLimit;
  const siteQsOut = u.questions.siteUsed >= u.questions.siteLimit;
  const mineOut = (!ctx.demoViewer && u.decks.used >= u.decks.limit) || u.questions.used >= u.questions.limit;
  const warn = siteDecksOut || siteQsOut || mineOut;
  return (
    <div
      role={warn ? "alert" : undefined}
      className={`flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border px-3 py-2 text-xs ${warn ? "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100" : "text-muted-foreground"}`}
    >
      {warn && <AlertTriangle className="size-4" aria-hidden />}
      <span>Free daily limits:</span>
      {!ctx.demoViewer && (
        <span>
          decks {u.decks.used}/{u.decks.limit}
        </span>
      )}
      <span>
        questions {u.questions.used}/{u.questions.limit}
        {ctx.demoViewer ? " (shared by all demo visitors)" : ""}
      </span>
      {siteDecksOut && <span className="font-medium">The site has used today&apos;s free deck analyses. Try again tomorrow.</span>}
      {siteQsOut && <span className="font-medium">The site has used today&apos;s free questions. Try again tomorrow.</span>}
    </div>
  );
}
