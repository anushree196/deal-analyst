import { CitedText, SourceList } from "@/components/memo-view";
import { Badge } from "@/components/ui/badge";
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
  must_have: { yes: { label: "met", cls: "text-emerald-700 dark:text-emerald-400" }, no: { label: "not met", cls: "text-red-700 dark:text-red-400" }, unknown: { label: "unknown", cls: "text-muted-foreground" } },
  nice_to_have: { yes: { label: "yes", cls: "text-emerald-700 dark:text-emerald-400" }, no: { label: "no", cls: "text-muted-foreground" }, unknown: { label: "unknown", cls: "text-muted-foreground" } },
  red_flag: { yes: { label: "present", cls: "text-red-700 dark:text-red-400" }, no: { label: "absent", cls: "text-emerald-700 dark:text-emerald-400" }, unknown: { label: "unknown", cls: "text-muted-foreground" } },
};
const TYPE_LABEL: Record<string, string> = { must_have: "Must-have", nice_to_have: "Nice-to-have", red_flag: "Red flag" };

function Dots({ score }: { score: number | null }) {
  if (score === null) return <span className="text-sm text-muted-foreground">not enough evidence</span>;
  return (
    <span className="flex items-center gap-1" aria-label={`${score} out of 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <span key={n} className={`size-2.5 rounded-full ${n <= score ? "bg-foreground" : "bg-muted"}`} />
      ))}
      <span className="ml-1 text-sm font-medium">{score}/5</span>
    </span>
  );
}

export function ScoresView({ rows }: { rows: ScoreRow[] }) {
  const overall = rows.find((r) => r.dimension === "overall")?.sources as OverallDetail | undefined;
  const dims = DIMENSIONS.map((d) => rows.find((r) => r.dimension === d)).filter((r): r is ScoreRow => !!r);
  if (!dims.length) return <p className="text-muted-foreground">Scores appear after the analysis agents run.</p>;

  return (
    <div className="flex flex-col gap-4">
      {overall && (
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 rounded-lg border p-4">
          <span className="text-sm text-muted-foreground">Overall{overall.thesis ? ` for ${overall.thesis}` : ""}</span>
          <span className="text-3xl font-semibold">{overall.overall ?? "—"}</span>
          <span className="text-sm text-muted-foreground">/ 5</span>
          <span className="w-full text-xs text-muted-foreground sm:w-auto">
            Weighted by the thesis: {Object.entries(overall.weights).map(([k, w]) => `${DIMENSION_LABELS[k as Dimension]} ${Math.round(w * 100)}%`).join(" · ")}
            {Object.keys(overall.used).length < DIMENSIONS.length ? ". Dimensions without a score are left out." : ""}
          </span>
        </div>
      )}
      <ul className="grid gap-3 md:grid-cols-2">
        {dims.map((r) => {
          const d = r.dimension as Dimension;
          const detail = (r.sources ?? { sources: [], strengths: [], gaps: [] }) as DimensionDetail;
          const prefix = `sc-${d}`;
          return (
            <li key={d} className={`flex min-w-0 flex-col gap-2 rounded-lg border p-4 ${d === "thesis_fit" ? "md:col-span-2" : ""}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-medium">{DIMENSION_LABELS[d]}</h3>
                <div className="flex items-center gap-2">
                  <Dots score={r.score} />
                  {r.confidence && <Badge variant="outline">{r.confidence} confidence</Badge>}
                </div>
              </div>
              {r.summary_md && (
                <p className="text-sm leading-6">
                  <CitedText text={r.summary_md} sources={detail.sources} prefix={prefix} />
                </p>
              )}
              {detail.adjustments?.map((a) => (
                <p key={a} className="rounded-md bg-amber-50 px-2 py-1 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-100">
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
