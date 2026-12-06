import { Gauge } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { CitedText, SourceList } from "@/components/memo-view";
import { GrowBar } from "@/components/motion";
import { DIMENSION_LABELS, type DimensionDetail, type OverallDetail } from "@/lib/schemas/analysis";
import { DIMENSIONS, type Dimension } from "@/lib/schemas/thesis";

export interface ScoreRow {
  dimension: string;
  score: number | null;
  confidence: string | null;
  summary_md: string | null;
  sources: unknown;
}

const STATUS: Record<string, Record<string, { label: string; cls: string }>> = {
  must_have: { yes: { label: "met", cls: "text-supported" }, no: { label: "not met", cls: "text-contradicted" }, unknown: { label: "unknown", cls: "text-muted-foreground" } },
  nice_to_have: { yes: { label: "yes", cls: "text-supported" }, no: { label: "no", cls: "text-muted-foreground" }, unknown: { label: "unknown", cls: "text-muted-foreground" } },
  red_flag: { yes: { label: "present", cls: "text-contradicted" }, no: { label: "absent", cls: "text-supported" }, unknown: { label: "unknown", cls: "text-muted-foreground" } },
};
const TYPE_LABEL: Record<string, string> = { must_have: "Must-have", nice_to_have: "Nice-to-have", red_flag: "Red flag" };

function ScoreBar({ score, delay = 0 }: { score: number | null; delay?: number }) {
  if (score === null) return <span className="text-sm text-muted-foreground">not enough evidence</span>;
  return (
    <span className="flex items-center gap-2" aria-label={`${score} out of 5`}>
      <span className="h-2 w-28 overflow-hidden rounded-full bg-muted sm:w-36">
        <GrowBar value={score / 5} delay={delay} className={score >= 4 ? "bg-supported" : score >= 3 ? "bg-primary" : "bg-primary/60"} />
      </span>
      <span className="tabular w-8 text-sm font-semibold">{score}/5</span>
    </span>
  );
}

export function ScoresView({ rows }: { rows: ScoreRow[] }) {
  const overall = rows.find((r) => r.dimension === "overall")?.sources as OverallDetail | undefined;
  const dims = DIMENSIONS.map((d) => rows.find((r) => r.dimension === d)).filter((r): r is ScoreRow => !!r);
  if (!dims.length) return <EmptyState icon={Gauge} title="Scores appear after the analysis agents run" body="Team, market, product, traction and thesis fit, each with its evidence and confidence." />;

  return (
    <div className="flex flex-col gap-4">
      {overall && (
        <div className="grid gap-5 rounded-2xl border bg-card p-5 shadow-sm sm:grid-cols-[auto_1fr] sm:items-center sm:p-6">
          <div className="flex flex-col">
            <span className="text-[0.65rem] tracking-wide text-muted-foreground uppercase">Overall{overall.thesis ? ` for ${overall.thesis}` : ""}</span>
            <span className="tabular text-5xl font-semibold tracking-tight text-primary">
              {overall.overall ?? "—"}
              <span className="text-lg font-normal text-muted-foreground"> / 5</span>
            </span>
          </div>
          <div className="flex flex-col gap-2 sm:border-l sm:pl-6">
            <span className="text-xs text-muted-foreground">Weighted by the thesis</span>
            <div className="flex h-2.5 overflow-hidden rounded-full bg-muted">
              {Object.entries(overall.weights).map(([k, w], i) => (
                <span key={k} className="h-full border-r-2 border-card last:border-r-0" style={{ width: `${w * 100}%`, background: `var(--chart-${(i % 5) + 1})` }} title={`${DIMENSION_LABELS[k as Dimension]} ${Math.round(w * 100)}%`} />
              ))}
            </div>
            <span className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
              {Object.entries(overall.weights).map(([k, w], i) => (
                <span key={k} className="flex items-center gap-1">
                  <span className="size-2 rounded-full" style={{ background: `var(--chart-${(i % 5) + 1})` }} aria-hidden />
                  {DIMENSION_LABELS[k as Dimension]} {Math.round(w * 100)}%
                </span>
              ))}
            </span>
            {Object.keys(overall.used).length < DIMENSIONS.length ? <span className="text-xs text-muted-foreground">Dimensions without a score are left out.</span> : null}
          </div>
        </div>
      )}
      <ul className="grid gap-3 md:grid-cols-2">
        {dims.map((r) => {
          const d = r.dimension as Dimension;
          const detail = (r.sources ?? { sources: [], strengths: [], gaps: [] }) as DimensionDetail;
          const prefix = `sc-${d}`;
          return (
            <li key={d} className={`flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-5 shadow-sm ${d === "thesis_fit" ? "md:col-span-2" : ""}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold tracking-tight">{DIMENSION_LABELS[d]}</h3>
                <div className="flex items-center gap-3">
                  <ScoreBar score={r.score} delay={0.1} />
                  {r.confidence && <span className="rounded-full border px-2 py-0.5 text-xs text-muted-foreground">{r.confidence} confidence</span>}
                </div>
              </div>
              {r.summary_md && (
                <p className="text-sm leading-6">
                  <CitedText text={r.summary_md} sources={detail.sources} prefix={prefix} />
                </p>
              )}
              {detail.adjustments?.map((a) => (
                <p key={a} className="rounded-md bg-caution-soft px-2 py-1 text-xs text-caution">
                  {a}
                </p>
              ))}
              {detail.criteria?.length ? (
                <div className="max-w-full overflow-x-auto">
                  <table className="w-full min-w-[32rem] text-sm">
                    <tbody>
                      {detail.criteria.map((c, i) => {
                        const st = STATUS[c.type]?.[c.status] ?? { label: c.status, cls: "" };
                        return (
                          <tr key={i} className="border-t align-top">
                            <td className="py-1.5 pr-2 text-xs text-muted-foreground">{TYPE_LABEL[c.type]}</td>
                            <td className="py-1.5 pr-2">{c.criterion}</td>
                            <td className={`py-1.5 pr-2 font-medium ${st.cls}`}>{st.label}</td>
                            <td className="py-1.5 text-muted-foreground">
                              <CitedText text={c.note} sources={detail.sources} prefix={prefix} />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : null}
              <div className="grid gap-2 text-sm sm:grid-cols-2">
                {detail.strengths.length > 0 && (
                  <div>
                    <p className="font-medium">Strengths</p>
                    <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
                      {detail.strengths.map((s, i) => (
                        <li key={i}>
                          <CitedText text={s} sources={detail.sources} prefix={prefix} />
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {detail.gaps.length > 0 && (
                  <div>
                    <p className="font-medium">Gaps</p>
                    <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
                      {detail.gaps.map((s, i) => (
                        <li key={i}>
                          <CitedText text={s} sources={detail.sources} prefix={prefix} />
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
              {detail.sources.length > 0 && (
                <details className="text-sm">
                  <summary className="cursor-pointer text-muted-foreground">Sources ({detail.sources.length})</summary>
                  <div className="mt-2">
                    <SourceList sources={detail.sources} prefix={prefix} />
                  </div>
                </details>
              )}
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-muted-foreground">
        Scores are a first pass by AI agents for human review. Team assessment is based on professional evidence only and is a starting point for conversation.
      </p>
    </div>
  );
}
