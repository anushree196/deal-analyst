import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-4 px-4 py-16">
      <h1 className="text-2xl font-semibold tracking-tight">Not found</h1>
      <p className="text-muted-foreground">This page doesn&apos;t exist, or it belongs to a workspace you&apos;re not a member of.</p>
      <div>
        <Button asChild>
          <Link href="/deals">Back to deals</Link>
        </Button>
      </div>
    </main>
  );
}
