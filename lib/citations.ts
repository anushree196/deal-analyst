// [S#] citation registry + validation (PLAN.md 7.6, 7.8). Every source the model may cite gets a
// stable id; the memo and claims store the list so the UI can open each citation.

export type SourceKind = "slide" | "web_page" | "past_memo" | "ic_note" | "thesis" | "bio" | "financials";

export interface Source {
  id: string; // "S1"
  kind: SourceKind;
  title: string;
  slide?: number | null;
  url?: string | null;
  date?: string | null;
  documentId?: string | null;
  /** The passage or quote the citation points at. */
  text: string;
}

export class SourceRegistry {
  private byKey = new Map<string, Source>();

  /** Adds a source (deduped by `key`) and returns its id. */
  add(key: string, src: Omit<Source, "id">): string {
    const hit = this.byKey.get(key);
    if (hit) return hit.id;
    const s = { id: `S${this.byKey.size + 1}`, ...src };
    this.byKey.set(key, s);
    return s.id;
  }

  get(id: string): Source | undefined {
    return this.list().find((s) => s.id === id);
  }

  list(): Source[] {
    return [...this.byKey.values()];
  }
}

const CITE = /\[(S\d+)(?:\s*,\s*(S\d+))*\]/g;

/** Ids cited in a text, in order of first use. Accepts "[S1]" and "[S1, S2]". */
export function citedIds(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/\[\s*(S\d+(?:\s*,\s*S\d+)*)\s*\]/g)) {
    for (const id of m[1].split(",").map((x) => x.trim())) if (!out.includes(id)) out.push(id);
  }
  return out;
}

/** Normalise "[S1, S2]" to "[S1][S2]" so each chip renders on its own. */
export function splitCitations(text: string): string {
  return text.replace(/\[\s*(S\d+(?:\s*,\s*S\d+)+)\s*\]/g, (_, ids: string) =>
    ids
      .split(",")
      .map((x) => `[${x.trim()}]`)
      .join(""),
  );
}

/** Sentences of narrative prose (tables, headings and code ignored). */
export function sentences(md: string): string[] {
  return md
    .split("\n")
    .filter((l) => l.trim() && !/^\s*(#|\||>|```)/.test(l))
    .map((l) => l.replace(/^\s*([-*]|\d+\.)\s+/, ""))
    .flatMap((l) => l.split(/(?<=[.!?](?:\s*\[S\d+(?:\s*,\s*S\d+)*\])*)\s+(?=[A-Z"“(])/))
    .map((s) => s.trim())
    .filter(Boolean);
}

export interface CitationReport {
  /** Sentences with a number but no [S#] (PLAN.md: flag uncited numeric sentences). */
  uncitedNumeric: string[];
  /** Cited ids not in the registry. */
  unknown: string[];
}

export function validateCitations(md: string, known: Iterable<string>): CitationReport {
  const ids = new Set(known);
  const uncitedNumeric = sentences(md).filter((s) => /\d/.test(s.replace(CITE, "")) && !citedIds(s).length && !s.trim().endsWith("?"));
  const unknown = citedIds(md).filter((id) => !ids.has(id));
  return { uncitedNumeric, unknown };
}

/** Removes citations to ids that don't exist (the model invented them), so no chip dangles. */
export function dropUnknownCitations(text: string, known: Iterable<string>): string {
  const ids = new Set(known);
  return splitCitations(text)
    .replace(/[ \t]*\[(S\d+)\]/g, (m, id: string) => (ids.has(id) ? m : ""))
    .replace(/[ \t]+([.,;:!?])/g, "$1");
}
