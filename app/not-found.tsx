import Link from "next/link";
import { Compass } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="mx-auto flex max-w-xl flex-col items-center gap-4 px-4 py-24 text-center">
      <span className="grid size-12 place-items-center rounded-full bg-ink-soft text-primary">
        <Compass className="size-6" aria-hidden />
      </span>
      <h1 className="text-2xl font-semibold tracking-tight">Not found</h1>
      <p className="text-muted-foreground">This page doesn&apos;t exist, or it belongs to a workspace you&apos;re not a member of.</p>
      <div className="flex gap-2">
        <Button asChild>
          <Link href="/deals">Back to deals</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/">Home</Link>
        </Button>
      </div>
    </main>
  );
}
