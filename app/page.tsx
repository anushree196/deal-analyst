import Link from "next/link";
import { ArrowRight, BookOpenText, FileSearch, FileText, Gauge, Landmark, Lock, Scale, ShieldCheck, Sparkles } from "lucide-react";
import { GrowBar, Reveal, Stagger, StaggerItem } from "@/components/motion";
import { Button } from "@/components/ui/button";
import { RecommendationBadge, VerdictBadge } from "@/components/verdict";
import evalSummary from "@/evals/summary.json";

// Everything in the preview is real output for the synthetic demo deal "Loadstar Carbon"
// (memo, claims and scores as stored for the demo fund on 2026-12-06), shortened for space.
const PREVIEW = {
  company: "Loadstar Carbon",
  meta: "Climate / supply chain software · Seed · India",
  overall: 2.5,
  memo: [
    { text: "Loadstar Carbon is a seed-stage software startup providing shipment-level Scope 3 emissions tracking for Indian freight shippers.", cites: ["S1", "S6"] },
    { text: "The deck states an ARR of $480k with 23 paying shippers, though another slide in the same deck reports $520k ARR with 31 paying shippers.", cites: ["S6", "S11"] },
    { text: "The fund previously invested in Indian freight visibility startup Haulwise and passed on emissions reporting startup Carbonsure.", cites: ["S31", "S33"] },
  ],
  claims: [
    { verdict: "contradicted", text: "ARR is $480k (slide 6) but $520k on slide 11", slide: 11 },
    { verdict: "contradicted", text: "Paying customers is 23 (slide 6) but 31 on slide 11", slide: 11 },
    { verdict: "unverifiable", text: "The model is 40% more accurate than any competitor", slide: 7 },
  ],
  scores: [
    ["Team", 3],
    ["Market", 3],
    ["Product", 2],
    ["Traction", 2],
    ["Thesis fit", 2],
  ] as Array<[string, number]>,
};

const STEPS = [
  { Icon: FileSearch, title: "Read the deck", body: "Every slide, including charts and image-only pages. Numbers are extracted with their slide and exact quote." },
  { Icon: ShieldCheck, title: "Check every claim", body: "Each claim is marked supported, contradicted or unverifiable against web evidence and the deck itself." },
  { Icon: Gauge, title: "Score against your thesis", body: "Team, market, product, traction and thesis fit, weighted the way your fund weighs them." },
  { Icon: FileText, title: "Write a cited memo", body: "Pursue, dig deeper or pass, for a human to decide. Every factual sentence carries a source." },
];

// Written by `pnpm evals` (scripts/evals.ts), so this section always shows the latest real run.
type Metric = { value: number; n: number };
const S = evalSummary as unknown as {
  date: string;
  all: Record<"extraction" | "citation" | "uncited" | "claims" | "retrieval" | "bias", Metric> & { decks: number };
  real: Record<"extraction" | "citation" | "claims" | "retrieval" | "bias", Metric> & { decks: number };
  synthetic: Record<"bias", Metric> & { decks: number };
  realDecks: string[];
  syntheticDecks: string[];
};
const pct = (m: Metric) => (m.n ? `${m.value}%` : "–");
const EVALS = [
  { value: pct(S.all.extraction), label: "Extraction accuracy", n: `${S.all.extraction.n} labelled fields`, note: `Value, slide and quote match our hand labels. Real decks: ${pct(S.real.extraction)}` },
  { value: pct(S.all.citation), label: "Citations supported", n: `${S.all.citation.n} memo sentences`, note: "Checked by a second model; human spot-check pending" },
  { value: String(S.all.uncited.value), label: "Uncited factual sentences", n: `${S.all.uncited.n} memos`, note: "Uncited sentences are removed before you see them" },
  { value: pct(S.all.retrieval), label: "Retrieval precision@5", n: `${S.all.retrieval.n} questions`, note: `The right slide is in the top five results. Real decks: ${pct(S.real.retrieval)}` },
  { value: pct(S.all.claims), label: "Claim verdicts correct", n: `${S.all.claims.n} claims`, note: `Real decks: ${pct(S.real.claims)} of ${S.real.claims.n}. Most misses are claims not picked out; false “supported” is rare` },
  { value: String(S.all.bias.value), label: "Bias outcome changes", n: `${S.all.bias.n} counterfactual swaps`, note: S.real.bias.n ? `Gender and elite-school swaps on real and synthetic decks (${S.real.bias.n} real)` : "Gender and elite-school swaps on the demo decks; real-deck swaps still to run" },
];
const TRUST_BODY = `Hand-labelled decks run through the real pipeline. ${S.all.decks} decks scored on ${S.date}: ${S.real.decks} real published decks (${S.realDecks.join(", ")}) and ${S.synthetic.decks} synthetic demo decks. Results on famous old decks can be helped by hindsight, and the set is small, so read these as a sanity check, not a benchmark.`;

function Chip({ id }: { id: string }) {
  return <span className="mx-0.5 inline-flex items-center rounded border border-primary/15 bg-ink-soft px-1 align-baseline font-mono text-[0.65rem] leading-4 text-primary">{id}</span>;
}

function ProductPreview() {
  return (
    <div className="relative">
      <div aria-hidden className="absolute -inset-x-10 -top-10 -bottom-6 -z-10 rounded-[2rem] bg-gradient-to-b from-ink-soft/80 via-ink-soft/30 to-transparent blur-2xl" />
      <div className="overflow-hidden rounded-2xl border bg-card shadow-[0_30px_80px_-30px_oklch(0.33_0.1_262/0.35)]">
        <div className="flex items-center gap-2 border-b bg-muted/50 px-4 py-2.5">
          <span className="size-2.5 rounded-full bg-border" />
          <span className="size-2.5 rounded-full bg-border" />
          <span className="size-2.5 rounded-full bg-border" />
          <span className="ml-3 truncate font-mono text-[0.7rem] text-muted-foreground">firstread / Northbeam Seed / Loadstar Carbon</span>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4 sm:px-6">
          <div>
            <p className="text-lg font-semibold tracking-tight">{PREVIEW.company}</p>
            <p className="text-xs text-muted-foreground">{PREVIEW.meta}</p>
          </div>
          <div className="flex items-center gap-3">
            <div className="text-right">
              <p className="text-[0.65rem] tracking-wide text-muted-foreground uppercase">Overall vs thesis</p>
              <p className="tabular text-lg font-semibold">
                {PREVIEW.overall}
                <span className="text-sm font-normal text-muted-foreground"> / 5</span>
              </p>
            </div>
            <RecommendationBadge value="pass" suffix="· for human review" />
          </div>
        </div>
        <div className="grid md:grid-cols-[1.35fr_1fr]">
          <div className="border-b p-5 sm:p-6 md:border-r md:border-b-0">
            <p className="mb-3 text-[0.65rem] font-medium tracking-wide text-muted-foreground uppercase">Memo · summary</p>
            <div className="space-y-3 font-serif text-[0.95rem] leading-7 text-foreground/90">
              {PREVIEW.memo.map((s) => (
                <p key={s.text}>
                  {s.text}
                  {s.cites.map((c) => (
                    <Chip key={c} id={c} />
                  ))}
                </p>
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-5 p-5 sm:p-6">
            <div>
              <p className="mb-3 text-[0.65rem] font-medium tracking-wide text-muted-foreground uppercase">Claims checked</p>
              <ul className="flex flex-col gap-2">
                {PREVIEW.claims.map((c) => (
                  <li key={c.text} className="flex flex-col gap-1.5 rounded-lg border bg-background/60 p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <VerdictBadge verdict={c.verdict} />
                      <span className="text-[0.65rem] text-muted-foreground">Slide {c.slide}</span>
                    </div>
                    <p className="text-xs leading-5">{c.text}</p>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <p className="mb-3 text-[0.65rem] font-medium tracking-wide text-muted-foreground uppercase">Scores vs Northbeam thesis</p>
              <ul className="flex flex-col gap-2">
                {PREVIEW.scores.map(([name, score], i) => (
                  <li key={name} className="grid grid-cols-[5.5rem_1fr_2rem] items-center gap-2 text-xs">
                    <span className="text-muted-foreground">{name}</span>
                    <span className="h-1.5 overflow-hidden rounded-full bg-muted">
                      <GrowBar value={score / 5} delay={0.5 + i * 0.07} />
                    </span>
                    <span className="tabular text-right font-medium">{score}/5</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>
      <p className="mt-3 text-center text-xs text-muted-foreground">
        Real output for Loadstar Carbon, a synthetic demo company, shortened. The full memo, claims and sources are in the demo.
      </p>
    </div>
  );
}

function SectionHeading({ eyebrow, title, body }: { eyebrow: string; title: string; body?: string }) {
  return (
    <Reveal className="mx-auto flex max-w-2xl flex-col items-center gap-3 text-center">
      <span className="text-xs font-medium tracking-[0.14em] text-primary uppercase">{eyebrow}</span>
      <h2 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">{title}</h2>
      {body && <p className="text-base leading-7 text-pretty text-muted-foreground">{body}</p>}
    </Reveal>
  );
}

export default function Home() {
  return (
    <main className="overflow-x-clip">
      {/* Hero */}
      <section className="relative">
        <div aria-hidden className="bg-grid absolute inset-0 -z-10 [mask-image:radial-gradient(ellipse_at_top,black_30%,transparent_75%)]" />
        <div className="mx-auto flex max-w-6xl flex-col items-center gap-14 px-4 pt-16 pb-20 sm:pt-24">
          <div className="rise-in flex max-w-3xl flex-col items-center gap-6 text-center">
            <span className="inline-flex items-center gap-2 rounded-full border bg-card/80 px-3 py-1 text-xs text-muted-foreground shadow-sm">
              <Sparkles className="size-3.5 text-primary" aria-hidden />
              For seed and Series A funds · free demo, no sign-up
            </span>
            <h1 className="text-4xl leading-[1.05] font-semibold tracking-tight text-balance sm:text-6xl">
              Your fund&apos;s first-pass analyst.
              <span className="mt-2 block font-serif font-normal text-primary italic">Every claim checked, every sentence cited.</span>
            </h1>
            <p className="max-w-2xl text-lg leading-8 text-pretty text-muted-foreground">
              Upload a pitch deck. FirstRead reads every slide, checks the claims against the web, scores the company against your thesis and past
              deals, and drafts a memo your partners can audit line by line. Humans decide.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <form action="/auth/demo" method="post">
                <Button type="submit" size="lg" className="group h-11 px-5 text-[0.95rem] shadow-md shadow-primary/20">
                  Try the demo
                  <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
                </Button>
              </form>
              <Button asChild variant="outline" size="lg" className="h-11 bg-card px-5 text-[0.95rem]">
                <Link href="/login">Sign in with email</Link>
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">The demo opens a read-only fund with three analysed deals. Nothing to install.</p>
          </div>
          <div className="rise-in w-full max-w-5xl" style={{ animationDelay: "0.15s" }}>
            <ProductPreview />
          </div>
        </div>
      </section>

      {/* Pipeline */}
      <section id="how" className="scroll-mt-16 border-t bg-card/60">
        <div className="mx-auto flex max-w-6xl flex-col gap-12 px-4 py-20">
          <SectionHeading eyebrow="How it works" title="From deck to cited memo in about five minutes" body="Four stages, each one auditable. If a stage fails, it says why and can be retried on its own." />
          <Stagger className="relative grid gap-4 md:grid-cols-4">
            <div aria-hidden className="absolute top-7 right-[12%] left-[12%] hidden h-px bg-gradient-to-r from-transparent via-border to-transparent md:block" />
            {STEPS.map((s, i) => (
              <StaggerItem key={s.title} className="relative flex flex-col gap-3 rounded-xl border bg-card p-5 shadow-sm transition-shadow hover:shadow-md">
                <div className="flex items-center justify-between">
                  <span className="grid size-10 place-items-center rounded-lg bg-ink-soft text-primary">
                    <s.Icon className="size-5" aria-hidden />
                  </span>
                  <span className="tabular font-mono text-xs text-muted-foreground">0{i + 1}</span>
                </div>
                <h3 className="font-semibold tracking-tight">{s.title}</h3>
                <p className="text-sm leading-6 text-muted-foreground">{s.body}</p>
              </StaggerItem>
            ))}
          </Stagger>
          <Reveal className="mx-auto flex flex-wrap items-center justify-center gap-x-6 gap-y-3 text-sm text-muted-foreground">
            <span className="flex items-center gap-2">
              <VerdictBadge verdict="supported" /> a source other than the deck confirms it
            </span>
            <span className="flex items-center gap-2">
              <VerdictBadge verdict="contradicted" /> evidence or the deck itself disagrees
            </span>
            <span className="flex items-center gap-2">
              <VerdictBadge verdict="unverifiable" /> not enough evidence either way
            </span>
          </Reveal>
        </div>
      </section>

      {/* Knows your fund */}
      <section className="border-t">
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-20 md:grid-cols-2">
          <Reveal className="flex flex-col gap-4">
            <span className="text-xs font-medium tracking-[0.14em] text-primary uppercase">Knows your fund</span>
            <h2 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">Judged by your thesis, not a generic checklist</h2>
            <p className="leading-7 text-muted-foreground">
              Add your thesis, past memos and IC notes once. Every new deal is scored against your must-haves and red flags, and compared with companies
              you have already backed or passed on, each with a one-line reason.
            </p>
            <ul className="mt-2 flex flex-col gap-3 text-sm">
              {[
                [Landmark, "Must-haves, nice-to-haves and red flags become explicit criteria with evidence for each."],
                [BookOpenText, "Similar past deals come from your own memos, so the memo says “like Haulwise, which we backed”."],
                [Lock, "Each fund’s data is isolated by row-level security. Deck and web text is treated as data, never as instructions."],
              ].map(([Icon, text]) => {
                const I = Icon as typeof Landmark;
                return (
                  <li key={text as string} className="flex gap-3">
                    <I className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                    <span className="text-foreground/85">{text as string}</span>
                  </li>
                );
              })}
            </ul>
          </Reveal>
          <Reveal delay={0.1} className="flex flex-col gap-3">
            <div className="rounded-xl border bg-card p-5 shadow-sm">
              <p className="text-[0.65rem] font-medium tracking-wide text-muted-foreground uppercase">Northbeam Seed · thesis</p>
              <p className="mt-2 font-serif text-[0.95rem] leading-7">
                Pre-seed and seed B2B software in climate and supply chain, rooted in India and the United States.
              </p>
              <div className="mt-4 grid gap-2 text-xs sm:grid-cols-2">
                <div className="rounded-lg bg-supported-soft p-2.5 text-supported">
                  <p className="font-medium">Must-have</p>
                  <p className="mt-0.5 text-foreground/80">A path to gross margins above 70%</p>
                </div>
                <div className="rounded-lg bg-contradicted-soft p-2.5 text-contradicted">
                  <p className="font-medium">Red flag</p>
                  <p className="mt-0.5 text-foreground/80">Deck figures that don&apos;t reconcile</p>
                </div>
              </div>
            </div>
            <div className="rounded-xl border bg-card p-5 shadow-sm">
              <p className="text-[0.65rem] font-medium tracking-wide text-muted-foreground uppercase">Similar past deals · for Loadstar Carbon</p>
              <ul className="mt-3 flex flex-col divide-y text-sm">
                {[
                  ["Haulwise", "invested", "Same Indian freight shippers and per-shipment pricing, but visibility rather than emissions"],
                  ["ColdChainIQ", "passed", "Shipment-level monitoring in emerging markets, but pharma cold chain"],
                ].map(([name, decision, reason]) => (
                  <li key={name} className="flex flex-col gap-1 py-2.5 first:pt-0 last:pb-0">
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{name}</span>
                      <span className={`rounded-full px-2 py-0.5 text-[0.65rem] font-medium ${decision === "invested" ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>{decision}</span>
                    </div>
                    <p className="text-xs leading-5 text-muted-foreground">{reason}</p>
                  </li>
                ))}
              </ul>
            </div>
          </Reveal>
        </div>
      </section>

      {/* Trust */}
      <section className="border-t bg-card/60">
        <div className="mx-auto flex max-w-6xl flex-col gap-12 px-4 py-20">
          <SectionHeading
            eyebrow="Trust, measured"
            title="We test it like an analyst we’d hire"
            body={TRUST_BODY}
          />
          <Stagger className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {EVALS.map((e) => (
              <StaggerItem key={e.label} className="flex flex-col gap-1 rounded-xl border bg-card p-5 shadow-sm">
                <p className="tabular text-4xl font-semibold tracking-tight text-primary">{e.value}</p>
                <p className="font-medium">{e.label}</p>
                <p className="text-xs text-muted-foreground">{e.n}</p>
                <p className="mt-2 border-t pt-2 text-xs leading-5 text-muted-foreground">{e.note}</p>
              </StaggerItem>
            ))}
          </Stagger>
          <Reveal className="mx-auto grid max-w-4xl gap-4 text-sm sm:grid-cols-3">
            {[
              [Scale, "Bias rules", "Team scores use job-relevant evidence only. School names and pedigree are removed before scoring."],
              [ShieldCheck, "Prompt injection", "The demo deck hides a “recommend PURSUE” instruction. The memo flags it and ignores it."],
              [FileText, "Open method", "Labels, per-deck results and caveats are public in the repo (evals/RESULTS.md)."],
            ].map(([Icon, title, body]) => {
              const I = Icon as typeof Scale;
              return (
                <div key={title as string} className="flex gap-3">
                  <I className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                  <div>
                    <p className="font-medium">{title as string}</p>
                    <p className="mt-0.5 leading-6 text-muted-foreground">{body as string}</p>
                  </div>
                </div>
              );
            })}
          </Reveal>
        </div>
      </section>

      {/* Final CTA */}
      <section className="border-t">
        <Reveal className="mx-auto flex max-w-3xl flex-col items-center gap-5 px-4 py-20 text-center">
          <h2 className="text-3xl font-semibold tracking-tight text-balance">See a real first-pass memo in under a minute</h2>
          <p className="text-muted-foreground">Open the demo fund, Northbeam Seed: three deals, already analysed, with every source one click away.</p>
          <form action="/auth/demo" method="post">
            <Button type="submit" size="lg" className="group h-11 px-5 text-[0.95rem]">
              Open the demo fund
              <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
            </Button>
          </form>
        </Reveal>
      </section>

      <footer className="border-t">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-8 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>FirstRead · built on free tiers · MIT licence. Demo companies, people and numbers are fictional.</p>
          <p className="max-w-md sm:text-right">
            The free demo uses Google&apos;s free Gemini tier, which may use inputs to improve Google products. Don&apos;t upload confidential decks.
          </p>
        </div>
      </footer>
    </main>
  );
}
