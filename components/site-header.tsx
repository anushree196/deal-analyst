import Link from "next/link";
import { Button } from "@/components/ui/button";
import { LogoMark, NavLinks } from "@/components/nav-links";
import { getUserContext } from "@/lib/access";

/** Workspace switcher and account controls. Plain forms, so it works without client JS. */
export async function SiteHeader() {
  const ctx = await getUserContext();
  return (
    <header className="sticky top-0 z-40 border-b border-border/70 bg-background/80 backdrop-blur-md supports-[backdrop-filter]:bg-background/70 print:hidden">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2.5 text-sm">
        <nav className="flex items-center gap-1">
          <Link href={ctx ? "/deals" : "/"} className="mr-3 flex items-center gap-2 font-semibold tracking-tight">
            <LogoMark />
            <span>Deal Analyst</span>
          </Link>
          {ctx && <NavLinks />}
        </nav>
        {ctx ? (
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {ctx.teams.length > 1 ? (
              <form action="/auth/team" method="post" className="flex items-center gap-1">
                <label className="sr-only" htmlFor="team">
                  Workspace
                </label>
                <select id="team" name="team" defaultValue={ctx.team.id} className="h-8 max-w-48 truncate rounded-md border bg-card px-2">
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
              <span className="inline-flex items-center gap-2 truncate rounded-full border bg-card px-3 py-1 text-xs text-muted-foreground">
                <span className="size-1.5 rounded-full bg-supported" aria-hidden />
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
