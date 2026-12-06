import Link from "next/link";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getUserContext } from "@/lib/access";
import { safeNext } from "@/lib/teams";

export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const next = safeNext(q.next);
  if (!q.error && (await getUserContext())) redirect(next);

  return (
    <main className="mx-auto flex max-w-md flex-col gap-6 px-4 py-12">
      <Link href="/" className="text-sm text-muted-foreground hover:underline">
        ← Deal Analyst
      </Link>
      <h1 className="text-3xl font-semibold tracking-tight">Sign in</h1>
      {q.sent ? (
        <div role="status" className="rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-100">
          Check your email for a sign-in link. It works once and expires in an hour. Open it on this device if you can.
        </div>
      ) : null}
      {q.error ? (
        <p role="alert" className="rounded-lg border border-destructive/40 p-3 text-sm text-destructive">
          {q.error.slice(0, 200)}
        </p>
      ) : null}
      <form action="/auth/login" method="post" className="flex flex-col gap-3">
        <input type="hidden" name="next" value={next} />
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Email
          <Input name="email" type="email" required autoComplete="email" inputMode="email" placeholder="you@fund.com" />
        </label>
        <Button type="submit">Email me a sign-in link</Button>
      </form>
      <p className="text-sm text-muted-foreground">You get your own empty workspace. No password needed.</p>
      <div className="flex flex-col gap-2 border-t pt-6">
        <p className="text-sm text-muted-foreground">Just looking?</p>
        <form action="/auth/demo" method="post">
          <Button type="submit" variant="outline" className="w-full">
            Try the demo (read-only)
          </Button>
        </form>
      </div>
    </main>
  );
}
