import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const STEPS = [
  ["Read the deck", "Slide by slide, including charts and image-heavy slides."],
  ["Check every claim", "Supported, contradicted or unverifiable, against live web evidence."],
  ["Score against your thesis", "Compared with your fund's past deals and IC notes."],
  ["Write a cited memo", "Pursue / dig deeper / pass, for human review, with founder questions."],
];

export default function Home() {
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-8 px-4 py-16">
      <div className="flex flex-col gap-3">
        <Badge variant="secondary" className="w-fit">Work in progress</Badge>
        <h1 className="text-4xl font-semibold tracking-tight">Deal Analyst</h1>
        <p className="text-lg text-muted-foreground">
          An AI analyst that does a VC associate&apos;s first-pass work on a startup, personalised to the fund
          that&apos;s looking at it. Humans decide.
        </p>
      </div>
      <div className="flex flex-wrap gap-3">
        <form action="/auth/demo" method="post">
          <Button type="submit">Try the demo</Button>
        </form>
        <Button asChild variant="outline">
          <Link href="/login">Sign in with email</Link>
        </Button>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {STEPS.map(([title, body]) => (
          <Card key={title}>
            <CardHeader>
              <CardTitle className="text-base">{title}</CardTitle>
              <CardDescription>{body}</CardDescription>
            </CardHeader>
            <CardContent />
          </Card>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">
        This free demo uses Google&apos;s free Gemini tier, which may use inputs to improve Google products.
        Don&apos;t upload confidential decks.
      </p>
    </main>
  );
}
