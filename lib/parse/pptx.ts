// PPTX decks: read slide XML directly (no model call). Gets text, speaker notes, tables and the
// exact numbers behind native charts. Slides that are mostly pictures can't be read this way,
// so we flag them and suggest uploading a PDF export.
import JSZip from "jszip";
import type { Chart, Slide, Table } from "../schemas/slides";

export function decodeXml(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

/** Paragraphs of a DrawingML fragment: text runs joined, one line per <a:p>. */
function paragraphs(xml: string): string[] {
  const out: string[] = [];
  for (const p of xml.match(/<a:p[ >][\s\S]*?<\/a:p>/g) ?? []) {
    const text = [...p.matchAll(/<a:t(?: [^>]*)?>([\s\S]*?)<\/a:t>|<a:br\/>/g)]
      .map((m) => (m[0] === "<a:br/>" ? "\n" : decodeXml(m[1])))
      .join("");
    if (text.trim()) out.push(text.trim());
  }
  return out;
}

function tablesOf(xml: string): Table[] {
  return (xml.match(/<a:tbl>[\s\S]*?<\/a:tbl>/g) ?? []).map((tbl) => ({
    title: null,
    rows: (tbl.match(/<a:tr[ >][\s\S]*?<\/a:tr>/g) ?? []).map((tr) =>
      (tr.match(/<a:tc[ >][\s\S]*?<\/a:tc>|<a:tc\/>/g) ?? []).map((tc) => paragraphs(tc).join(" ")),
    ),
  }));
}

function shapes(xml: string): string[] {
  return xml.match(/<p:sp>[\s\S]*?<\/p:sp>|<p:sp [\s\S]*?<\/p:sp>/g) ?? [];
}

function placeholderType(sp: string): string | null {
  return /<p:ph(?: [^>]*?)? type="([^"]+)"/.exec(sp)?.[1] ?? (/<p:ph[ />]/.test(sp) ? "body" : null);
}

export function parseChartXml(xml: string): Chart {
  const type = /<c:(bar|line|pie|area|scatter|doughnut|radar|bubble)Chart>/.exec(xml)?.[1] ?? null;
  const titleXml = /<c:title>([\s\S]*?)<\/c:title>/.exec(xml)?.[1];
  const title = titleXml ? paragraphs(titleXml).join(" ") || null : null;
  const pts = (frag: string | undefined) =>
    [...(frag ?? "").matchAll(/<c:pt idx="(\d+)">\s*<c:v>([\s\S]*?)<\/c:v>/g)].map((m) => ({ idx: Number(m[1]), v: decodeXml(m[2]) }));
  const series = (xml.match(/<c:ser>[\s\S]*?<\/c:ser>/g) ?? []).map((ser) => {
    const name = /<c:tx>[\s\S]*?<c:v>([\s\S]*?)<\/c:v>/.exec(ser)?.[1];
    const cats = new Map(pts(/<c:cat>([\s\S]*?)<\/c:cat>/.exec(ser)?.[1]).map((p) => [p.idx, p.v]));
    const vals = pts(/<c:val>([\s\S]*?)<\/c:val>/.exec(ser)?.[1]);
    return {
      name: name ? decodeXml(name) : null,
      points: vals
        .filter((p) => Number.isFinite(Number(p.v)))
        .map((p) => ({ label: cats.get(p.idx) ?? String(p.idx + 1), value: Number(p.v) })),
    };
  });
  return { title, type, unit: null, series };
}

function resolve(fromDir: string, target: string): string {
  if (target.startsWith("/")) return target.slice(1);
  const parts = fromDir.split("/").filter(Boolean);
  for (const seg of target.split("/")) {
    if (seg === "..") parts.pop();
    else if (seg !== ".") parts.push(seg);
  }
  return parts.join("/");
}

async function rels(zip: JSZip, partPath: string): Promise<Array<{ id: string; type: string; target: string }>> {
  const dir = partPath.slice(0, partPath.lastIndexOf("/"));
  const name = partPath.slice(partPath.lastIndexOf("/") + 1);
  const xml = await zip.file(`${dir}/_rels/${name}.rels`)?.async("string");
  if (!xml) return [];
  return [...xml.matchAll(/<Relationship ([^>]*?)\/?>/g)].map((m) => {
    const attr = (k: string) => new RegExp(`${k}="([^"]*)"`).exec(m[1])?.[1] ?? "";
    return { id: attr("Id"), type: attr("Type"), target: resolve(dir, attr("Target")) };
  });
}

export interface PptxResult {
  slides: Slide[];
  warnings: string[];
}

export async function parsePptx(bytes: Uint8Array): Promise<PptxResult> {
  const zip = await JSZip.loadAsync(bytes);
  const pres = await zip.file("ppt/presentation.xml")?.async("string");
  if (!pres) throw new Error("Not a PowerPoint file (ppt/presentation.xml missing)");
  const presRels = new Map((await rels(zip, "ppt/presentation.xml")).map((r) => [r.id, r.target]));
  const order = [...pres.matchAll(/<p:sldId [^>]*r:id="([^"]+)"/g)].map((m) => presRels.get(m[1])).filter(Boolean) as string[];

  const slides: Slide[] = [];
  const warnings: string[] = [];
  for (const [i, path] of order.entries()) {
    const number = i + 1;
    const xml = (await zip.file(path)?.async("string")) ?? "";
    const slideRels = await rels(zip, path);

    const tables = tablesOf(xml);
    const withoutTables = xml.replace(/<a:tbl>[\s\S]*?<\/a:tbl>/g, "");
    let title: string | null = null;
    const lines: string[] = [];
    for (const sp of shapes(withoutTables)) {
      const ph = placeholderType(sp);
      if (ph === "sldNum" || ph === "dt" || ph === "ftr") continue;
      const paras = paragraphs(sp);
      if (!title && (ph === "title" || ph === "ctrTitle") && paras.length) title = paras.join(" ");
      lines.push(...paras);
    }
    // Text in grouped shapes / connectors not caught above.
    if (!lines.length) lines.push(...paragraphs(withoutTables));

    const charts: Chart[] = [];
    for (const r of slideRels.filter((r) => r.type.endsWith("/chart"))) {
      const cx = await zip.file(r.target)?.async("string");
      if (cx) charts.push(parseChartXml(cx));
    }

    const notesRel = slideRels.find((r) => r.type.endsWith("/notesSlide"));
    let notes = "";
    if (notesRel) {
      const nx = (await zip.file(notesRel.target)?.async("string")) ?? "";
      notes = shapes(nx)
        .filter((sp) => placeholderType(sp) === "body")
        .flatMap(paragraphs)
        .join("\n");
    }

    const pictures = (xml.match(/<p:pic>/g) ?? []).length;
    const bodyChars = lines.filter((l) => l !== title).join(" ").length;
    const image_heavy = pictures > 0 && bodyChars < 40 && charts.length === 0 && tables.length === 0;
    if (image_heavy) warnings.push(`Slide ${number} is mostly images; export the deck as PDF so its content can be read`);

    const text = [lines.join("\n"), notes ? `Speaker notes: ${notes}` : ""].filter(Boolean).join("\n\n");
    slides.push({
      number,
      title,
      text,
      tables,
      chart_values: charts,
      image_heavy,
      visual_notes: image_heavy ? `${pictures} image(s) not read from PPTX` : null,
    });
  }
  if (!slides.length) throw new Error("The presentation has no slides");
  return { slides, warnings };
}
