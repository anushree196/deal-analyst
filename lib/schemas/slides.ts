import { z } from "zod";

// Per-slide record produced by ingest (Gemini for PDF, our parser for PPTX).

export const TableSchema = z.object({
  title: z.string().nullable().describe("Table heading if any"),
  rows: z.array(z.array(z.string())).describe("Rows of cells, first row is the header if there is one"),
});

export const ChartPointSchema = z.object({
  label: z.string().describe("Category or x-axis label, e.g. 'Jan 2026'"),
  value: z.number().describe("Numeric value as shown, without units or thousands separators"),
});

export const ChartSchema = z.object({
  title: z.string().nullable(),
  type: z.string().nullable().describe("bar, line, pie, …"),
  unit: z.string().nullable().describe("Unit of the values, e.g. '$k', '%', 'users'"),
  series: z.array(z.object({ name: z.string().nullable(), points: z.array(ChartPointSchema) })),
});

export const SlideSchema = z.object({
  number: z.number().int().min(1),
  title: z.string().nullable(),
  text: z.string().describe("All readable text on the slide in reading order, including text inside images"),
  tables: z.array(TableSchema),
  chart_values: z.array(ChartSchema),
  image_heavy: z.boolean().describe("True if most of the slide's content is an image, screenshot or diagram rather than text"),
  visual_notes: z.string().nullable().describe("Short description of images/diagrams that text alone doesn't capture"),
});

export const DeckSchema = z.object({ slides: z.array(SlideSchema) });

export type Slide = z.infer<typeof SlideSchema>;
export type Chart = z.infer<typeof ChartSchema>;
export type Table = z.infer<typeof TableSchema>;

/** Text used for search: slide text plus tables and chart values written out. */
export function slideSearchText(s: Slide): string {
  const parts = [s.text.trim()];
  for (const t of s.tables) {
    parts.push([t.title ? `Table: ${t.title}` : "Table:", ...t.rows.map((r) => r.join(" | "))].join("\n"));
  }
  for (const c of s.chart_values) {
    const head = `Chart${c.title ? `: ${c.title}` : ""}${c.unit ? ` (${c.unit})` : ""}`;
    const series = c.series.map((se) => `${se.name ? `${se.name}: ` : ""}${se.points.map((p) => `${p.label} = ${p.value}`).join(", ")}`);
    parts.push([head, ...series].join("\n"));
  }
  if (s.visual_notes) parts.push(`Visual: ${s.visual_notes}`);
  return parts.filter(Boolean).join("\n\n");
}
