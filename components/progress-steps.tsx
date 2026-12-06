"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Circle, Loader2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";

export interface StepRun {
  stage: string;
  status: "pending" | "running" | "done" | "error";
  error: string | null;
}

interface Props {
  dealId: string;
  stages: Array<{ name: string; label: string }>;
  initialRuns: StepRun[];
  canRetry: boolean;
}

/** Shows pipeline progress and keeps advancing it, one stage per request, while stages are pending. */
export function ProgressSteps({ dealId, stages, initialRuns, canRetry }: Props) {
  const router = useRouter();
  const [runs, setRuns] = useState(initialRuns);
  const [busy, setBusy] = useState(false);
  const stopped = useRef(false);

  const active = runs.some((r) => r.status === "pending" || r.status === "running");

  useEffect(() => {
    stopped.current = false;
    if (!active) return;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try {
        const res = await fetch(`/api/deals/${dealId}/advance`, { method: "POST" });
        const body = await res.json();
        if (stopped.current) return;
        if (body.runs) setRuns(body.runs);
        router.refresh();
        const state = body.result?.state;
        if (state === "finished" || state === "blocked" || body.result?.status === "error") return;
        timer = setTimeout(tick, state === "busy" ? 4000 : 300);
      } catch {
        timer = setTimeout(tick, 5000);
      }
    };
    tick();
    return () => {
      stopped.current = true;
      clearTimeout(timer);
    };
  }, [active, dealId, router]);

  async function retry(stage: string) {
    setBusy(true);
    const res = await fetch(`/api/deals/${dealId}/retry`, { method: "POST", body: JSON.stringify({ stage }) });
    const body = await res.json();
    setBusy(false);
    if (body.runs) setRuns(body.runs);
  }

  if (!runs.length) return null;
  const byStage = new Map(runs.map((r) => [r.stage, r]));
  const shown = stages.filter((s) => byStage.has(s.name));
  const done = shown.filter((s) => byStage.get(s.name)!.status === "done").length;
  const failed = shown.some((s) => byStage.get(s.name)!.status === "error");
  const complete = done === shown.length;

  return (
    <div className="rounded-xl border bg-card px-4 py-3 shadow-sm">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-medium">
          {complete ? "Analysis complete" : failed ? "A step needs attention" : "Analysing…"}
          <span className="ml-2 font-normal text-muted-foreground tabular">
            {done}/{shown.length} steps
          </span>
        </span>
        {!complete && !failed && <span className="text-muted-foreground">Usually about five minutes. You can leave this page; it carries on.</span>}
      </div>
      <div className="mb-3 h-1 overflow-hidden rounded-full bg-muted" aria-hidden>
        <div className={`h-full rounded-full transition-[width] duration-700 ease-out ${failed ? "bg-destructive" : complete ? "bg-supported" : "bg-primary"}`} style={{ width: `${(done / Math.max(1, shown.length)) * 100}%` }} />
      </div>
      <ol className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:gap-x-5 sm:gap-y-1.5">
        {shown.map((s) => {
          const r = byStage.get(s.name)!;
          return (
            <li key={s.name} className="flex items-center gap-1.5 text-xs">
              {r.status === "done" && <CheckCircle2 className="size-3.5 text-supported" aria-hidden />}
              {r.status === "running" && <Loader2 className="size-3.5 animate-spin text-primary" aria-hidden />}
              {r.status === "pending" && <Circle className="size-3.5 text-muted-foreground/60" aria-hidden />}
              {r.status === "error" && <XCircle className="size-3.5 text-destructive" aria-hidden />}
              <span className={r.status === "pending" ? "text-muted-foreground" : r.status === "running" ? "font-medium text-primary" : "text-foreground/80"}>{s.label}</span>
              {r.status === "error" && (
                <>
                  <span className="text-destructive">— {r.error}</span>
                  {canRetry && (
                    <Button size="sm" variant="outline" className="h-6 px-2 text-xs" disabled={busy} onClick={() => retry(s.name)}>
                      Retry
                    </Button>
                  )}
                </>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
