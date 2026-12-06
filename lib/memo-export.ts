// Memo export (PLAN.md 7.6): a standalone markdown file with the cited sources listed at the end.
import { citedIds, type Source } from "./citations";

export function memoMarkdown(body: string, sources: Source[]): string {
  const cited = new Set(citedIds(body));
  const list = sources
    .filter((s) => cited.has(s.id))
    .map((s) => {
      const where = s.kind === "slide" ? `pitch deck, slide ${s.slide ?? "?"}` : s.url ? s.url : s.kind.replace("_", " ");
      return `- **[${s.id}]** ${s.title.replace(/\s+/g, " ")} — ${where}${s.date ? ` (${s.date.slice(0, 10)})` : ""}`;
    })
    .join("\n");
  return `${body.trimEnd()}\n\n## Sources\n\n${list || "- None"}\n`;
}

/** A safe file name like "loadstar-carbon-memo-2026-12-06.md". */
export function memoFileName(company: string, date: string): string {
  const slug = company.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "deal";
  return `${slug}-memo-${date.slice(0, 10)}.md`;
}
