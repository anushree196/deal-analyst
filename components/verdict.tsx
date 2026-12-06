// Shared status language: claim verdicts and memo recommendations look the same everywhere.
import { CheckCircle2, CircleHelp, CircleSlash, Search, ThumbsUp, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";

export type Verdict = "supported" | "contradicted" | "unverifiable";

const VERDICT: Record<Verdict, { label: string; cls: string; Icon: typeof CheckCircle2 }> = {
  supported: { label: "Supported", cls: "border-supported/25 bg-supported-soft text-supported", Icon: CheckCircle2 },
  contradicted: { label: "Contradicted", cls: "border-contradicted/25 bg-contradicted-soft text-contradicted", Icon: XCircle },
  unverifiable: { label: "Unverifiable", cls: "border-unverifiable/20 bg-unverifiable-soft text-unverifiable", Icon: CircleHelp },
};

export const VERDICT_BORDER: Record<string, string> = {
  supported: "border-l-supported",
  contradicted: "border-l-contradicted",
  unverifiable: "border-l-unverifiable/40",
};

export function VerdictBadge({ verdict, className }: { verdict: string | null; className?: string }) {
  const v = verdict && verdict in VERDICT ? VERDICT[verdict as Verdict] : null;
  if (!v)
    return <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium text-muted-foreground", className)}>Not checked yet</span>;
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium", v.cls, className)}>
      <v.Icon className="size-3.5" aria-hidden />
      {v.label}
    </span>
  );
}

const REC: Record<string, { label: string; cls: string; Icon: typeof ThumbsUp }> = {
  pursue: { label: "Pursue", cls: "border-supported/30 bg-supported-soft text-supported", Icon: ThumbsUp },
  dig_deeper: { label: "Dig deeper", cls: "border-caution/30 bg-caution-soft text-caution", Icon: Search },
  pass: { label: "Pass", cls: "border-unverifiable/25 bg-unverifiable-soft text-foreground/80", Icon: CircleSlash },
};

export function RecommendationBadge({ value, size = "md", suffix, className }: { value: string | null | undefined; size?: "sm" | "md"; suffix?: string; className?: string }) {
  const r = value ? REC[value] : null;
  if (!r) return null;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border font-medium whitespace-nowrap",
        size === "sm" ? "px-2 py-0.5 text-xs" : "px-3 py-1 text-sm",
        r.cls,
        className,
      )}
    >
      <r.Icon className={size === "sm" ? "size-3.5" : "size-4"} aria-hidden />
      {r.label}
      {suffix ? <span className="font-normal opacity-75">{suffix}</span> : null}
    </span>
  );
}
