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

  return (
    <ol className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:gap-x-6">
      {stages.map((s) => {
        const r = byStage.get(s.name);
        if (!r) return null;
        return (
          <li key={s.name} className="flex items-center gap-2 text-sm">
            {r.status === "done" && <CheckCircle2 className="size-4 text-emerald-600" aria-hidden />}
            {r.status === "running" && <Loader2 className="size-4 animate-spin text-muted-foreground" aria-hidden />}
            {r.status === "pending" && <Circle className="size-4 text-muted-foreground" aria-hidden />}
            {r.status === "error" && <XCircle className="size-4 text-destructive" aria-hidden />}
            <span className={r.status === "pending" ? "text-muted-foreground" : ""}>{s.label}</span>
            {r.status === "error" && (
              <>
                <span className="text-destructive">— {r.error}</span>
                {canRetry && (
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => retry(s.name)}>
                    Retry
                  </Button>
                )}
              </>
            )}
          </li>
        );
      })}
    </ol>
  );
}
