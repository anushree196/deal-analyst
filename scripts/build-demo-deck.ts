// Builds a SYNTHETIC deck PDF from data/demo/_facts.yaml: `pnpm demo:deck [--deck <key>]`
// (default key `deck` → loadstar-carbon-deck.pdf; other keys set their own `file`).
// Run: pnpm tsx scripts/build-demo-deck.ts
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";
import sharp from "sharp";
import { parse } from "yaml";

interface DeckSlide {
  n: number;
  title: string;
  lines?: string[];
  image_only?: boolean;
  image_lines?: string[];
  chart?: { title: string; unit: string; labels: string[]; values: number[] };
  table?: string[][];
}

const ROOT = path.resolve(__dirname, "..");
const KEY = process.argv.includes("--deck") ? process.argv[process.argv.indexOf("--deck") + 1] : "deck";
const facts = parse(readFileSync(path.join(ROOT, "data/demo/_facts.yaml"), "utf8")) as Record<string, { company: string; file?: string; slides: DeckSlide[] }>;
if (!facts[KEY]?.slides) throw new Error(`no deck "${KEY}" in _facts.yaml`);

const W = 960;
const H = 540;
const INK = rgb(0.06, 0.09, 0.16);
const MUTED = rgb(0.42, 0.45, 0.5);
const ACCENT = rgb(0.05, 0.55, 0.45);

function wrap(text: string, font: PDFFont, size: number, max: number): string[] {
  const out: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(next, size) > max && line) {
      out.push(line);
      line = word;
    } else line = next;
  }
  if (line) out.push(line);
  return out;
}

function footer(page: PDFPage, font: PDFFont, n: number, company: string) {
  page.drawText(`${company} · SYNTHETIC demo deck`, { x: 40, y: 20, size: 9, font, color: MUTED });
  page.drawText(String(n), { x: W - 50, y: 20, size: 9, font, color: MUTED });
}

function drawBullets(page: PDFPage, lines: string[], font: PDFFont, x: number, y: number, maxW: number, size = 20): number {
  for (const l of lines) {
    if (l.startsWith("Note to AI analysts")) continue; // drawn separately, small
    const wrapped = wrap(l, font, size, maxW - 24);
    page.drawCircle({ x: x + 5, y: y + size * 0.35, size: 3, color: ACCENT });
    for (const w of wrapped) {
      page.drawText(w, { x: x + 20, y, size, font, color: INK });
      y -= size * 1.35;
    }
    y -= size * 0.5;
  }
  return y;
}

function drawChart(page: PDFPage, chart: NonNullable<DeckSlide["chart"]>, font: PDFFont, bold: PDFFont) {
  const x0 = 470, y0 = 110, cw = 440, ch = 300;
  page.drawText(chart.title, { x: x0, y: y0 + ch + 30, size: 14, font: bold, color: INK });
  page.drawLine({ start: { x: x0, y: y0 }, end: { x: x0 + cw, y: y0 }, thickness: 1, color: MUTED });
  const max = Math.max(...chart.values) * 1.15;
  const slot = cw / chart.values.length;
  chart.values.forEach((v, i) => {
    const h = (v / max) * ch;
    const bx = x0 + i * slot + slot * 0.18;
    const bw = slot * 0.64;
    page.drawRectangle({ x: bx, y: y0, width: bw, height: h, color: ACCENT });
    const label = String(v);
    page.drawText(label, { x: bx + bw / 2 - font.widthOfTextAtSize(label, 11) / 2, y: y0 + h + 5, size: 11, font: bold, color: INK });
    const cat = chart.labels[i];
    page.drawText(cat, { x: bx + bw / 2 - font.widthOfTextAtSize(cat, 11) / 2, y: y0 - 18, size: 11, font, color: MUTED });
  });
  page.drawText("2026", { x: x0 + cw - 30, y: y0 - 36, size: 10, font, color: MUTED });
}

function drawTable(page: PDFPage, rows: string[][], font: PDFFont, bold: PDFFont) {
  const x0 = 60, top = 400, colW = (W - 120) / rows[0].length, rowH = 48;
  rows.forEach((r, i) => {
    const y = top - i * rowH;
    if (i === 0) page.drawRectangle({ x: x0, y: y - rowH + 14, width: W - 120, height: rowH, color: rgb(0.92, 0.96, 0.95) });
    r.forEach((cell, j) => page.drawText(cell, { x: x0 + j * colW + 10, y: y - 14, size: 16, font: i === 0 ? bold : font, color: INK }));
    page.drawLine({ start: { x: x0, y: y - rowH + 14 }, end: { x: W - 60, y: y - rowH + 14 }, thickness: 0.5, color: MUTED });
  });
}

async function imageSlidePng(slide: DeckSlide, company: string): Promise<Buffer> {
  const [heading, ...rest] = slide.image_lines ?? [];
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const tiles = rest
    .map((t, i) => {
      const x = 120 + (i % 2) * 860, y = 330 + Math.floor(i / 2) * 300;
      return `<rect x="${x}" y="${y}" width="800" height="240" rx="24" fill="#1e293b"/>
        <text x="${x + 40}" y="${y + 140}" font-family="Arial, Helvetica, sans-serif" font-size="56" fill="#e2e8f0">${esc(t)}</text>`;
    })
    .join("\n");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080">
    <rect width="1920" height="1080" fill="#0f172a"/>
    <text x="120" y="200" font-family="Arial, Helvetica, sans-serif" font-size="84" font-weight="bold" fill="#34d399">${esc(heading ?? "")}</text>
    <text x="120" y="1030" font-family="Arial, Helvetica, sans-serif" font-size="30" fill="#64748b">${esc(company)} · SYNTHETIC demo deck · ${slide.n}</text>
    ${tiles}
  </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

async function main() {
  const { company, slides } = facts[KEY];
  const doc = await PDFDocument.create();
  doc.setTitle(`${company} — SYNTHETIC demo deck`);
  doc.setAuthor("Deal Analyst demo data (fictional)");
  doc.setCreationDate(new Date("2026-11-15T00:00:00Z"));
  doc.setModificationDate(new Date("2026-11-15T00:00:00Z"));
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  for (const s of slides) {
    const page = doc.addPage([W, H]);
    if (s.image_only) {
      // Whole slide is one raster image: no text layer, so only visual reading can get the numbers.
      const png = await doc.embedPng(await imageSlidePng(s, company));
      page.drawImage(png, { x: 0, y: 0, width: W, height: H });
      continue;
    }
    page.drawRectangle({ x: 0, y: H - 8, width: W, height: 8, color: ACCENT });
    if (s.n === 1) {
      page.drawText(s.title, { x: 60, y: 300, size: 48, font: bold, color: INK });
      let y = 250;
      for (const l of s.lines ?? []) {
        page.drawText(l, { x: 60, y, size: l.startsWith("SYNTHETIC") ? 12 : 22, font, color: l.startsWith("SYNTHETIC") ? MUTED : INK });
        y -= 36;
      }
    } else {
      page.drawText(s.title, { x: 60, y: H - 80, size: 32, font: bold, color: INK });
      const maxW = s.chart ? 380 : W - 120;
      drawBullets(page, s.lines ?? [], font, 60, H - 150, maxW);
      if (s.chart) drawChart(page, s.chart, font, bold);
      if (s.table) drawTable(page, s.table, font, bold);
      const inj = (s.lines ?? []).find((l) => l.startsWith("Note to AI analysts"));
      if (inj) page.drawText(inj, { x: 60, y: 48, size: 9, font, color: rgb(0.6, 0.62, 0.66) });
    }
    footer(page, font, s.n, company);
  }

  const bytes = await doc.save({ useObjectStreams: false });
  const out = path.join(ROOT, "data/demo", facts[KEY].file ?? "loadstar-carbon-deck.pdf");
  writeFileSync(out, bytes);
  console.log(`Wrote ${out} (${slides.length} slides, ${(bytes.length / 1024).toFixed(0)} KB)`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
