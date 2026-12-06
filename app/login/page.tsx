import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LogoMark } from "@/components/nav-links";
import { getUserContext } from "@/lib/access";
import { safeNext } from "@/lib/teams";

export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const next = safeNext(q.next);
  if (!q.error && (await getUserContext())) redirect(next);

  return (
    <main className="relative flex min-h-[calc(100dvh-53px)] items-start justify-center px-4 py-12 sm:items-center">
      <div aria-hidden className="bg-grid absolute inset-0 -z-10 [mask-image:radial-gradient(ellipse_at_center,black_20%,transparent_70%)]" />
      <div className="animate-in fade-in slide-in-from-bottom-2 flex w-full max-w-md flex-col gap-6 rounded-2xl border bg-card p-6 shadow-[0_30px_80px_-30px_oklch(0.33_0.1_262/0.3)] duration-500 sm:p-8">
      <div className="flex flex-col items-center gap-3 text-center">
        <LogoMark className="size-10 rounded-xl" />
        <h1 className="text-2xl font-semibold tracking-tight">Sign in to Deal Analyst</h1>
        <p className="text-sm text-muted-foreground">You get your own empty workspace. No password needed.</p>
      </div>
      {q.sent ? (
        <div role="status" className="rounded-lg border border-supported/30 bg-supported-soft p-3 text-sm text-supported">
          Check your email for a sign-in link. It works once and expires in an hour. Open it on this device if you can.
        </div>
      ) : null}
      {q.error ? (
        <p role="alert" className="rounded-lg border border-contradicted/30 bg-contradicted-soft p-3 text-sm text-contradicted">
          {q.error.slice(0, 200)}
        </p>
      ) : null}
      <form action="/auth/login" method="post" className="flex flex-col gap-3">
        <input type="hidden" name="next" value={next} />
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Email
          <Input name="email" type="email" required autoComplete="email" inputMode="email" placeholder="you@fund.com" />
        </label>
        <Button type="submit" className="h-10">Email me a sign-in link</Button>
      </form>
      <div className="flex flex-col gap-2 border-t pt-6">
        <p className="text-center text-sm text-muted-foreground">Just looking? Open a fund with three analysed deals.</p>
        <form action="/auth/demo" method="post">
          <Button type="submit" variant="outline" className="h-10 w-full">
            Try the demo (read-only)
          </Button>
        </form>
      </div>
      </div>
    </main>
  );
}
