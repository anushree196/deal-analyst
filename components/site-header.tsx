import Link from "next/link";
import { Button } from "@/components/ui/button";
import { getUserContext } from "@/lib/access";

/** Workspace switcher and account controls. Plain forms, so it works without client JS. */
export async function SiteHeader() {
  const ctx = await getUserContext();
  return (
    <header className="border-b print:hidden">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2 text-sm">
        <nav className="flex items-center gap-4">
          <Link href={ctx ? "/deals" : "/"} className="font-semibold">
            Deal Analyst
          </Link>
          {ctx && (
            <>
              <Link href="/deals" className="text-muted-foreground hover:text-foreground">
                Deals
              </Link>
              <Link href="/fund" className="text-muted-foreground hover:text-foreground">
                Fund
              </Link>
              <Link href="/activity" className="text-muted-foreground hover:text-foreground">
                Activity
              </Link>
            </>
          )}
        </nav>
        {ctx ? (
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {ctx.teams.length > 1 ? (
              <form action="/auth/team" method="post" className="flex items-center gap-1">
                <label className="sr-only" htmlFor="team">
                  Workspace
                </label>
                <select id="team" name="team" defaultValue={ctx.team.id} className="h-8 max-w-48 truncate rounded-md border bg-background px-2">
                  {ctx.teams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                      {t.role === "viewer" ? " (read-only)" : ""}
                    </option>
                  ))}
                </select>
                <Button type="submit" size="sm" variant="outline">
                  Switch
                </Button>
              </form>
            ) : (
              <span className="truncate text-muted-foreground">
                {ctx.team.name}
                {ctx.team.role === "viewer" ? " (read-only)" : ""}
              </span>
            )}
            <span className="hidden truncate text-muted-foreground sm:inline">{ctx.demoViewer ? "Demo visitor" : ctx.user.email}</span>
            <form action="/auth/signout" method="post">
              <Button type="submit" size="sm" variant="ghost">
                Sign out
              </Button>
            </form>
          </div>
        ) : (
          <Button asChild size="sm" variant="ghost">
            <Link href="/login">Sign in</Link>
          </Button>
        )}
      </div>
    </header>
  );
}
