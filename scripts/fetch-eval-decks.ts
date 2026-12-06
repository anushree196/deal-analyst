// pnpm evals:fetch: downloads approved eval decks that have a direct `url` into evals/decks/
// (git-ignored; decks stay the copyright of their companies). Skips files already present.
// Hosts that need a login (SlideShare, DocSend) can't be fetched: save those by hand.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parse } from "yaml";

const ROOT = path.resolve(__dirname, "..");
const DIR = path.join(ROOT, "evals/decks");

async function main() {
  mkdirSync(DIR, { recursive: true });
  const decks = parse(readFileSync(path.join(ROOT, "evals/decks.yaml"), "utf8")) as Array<{ id: string; status: string; url?: string; file?: string; page?: string }>;
  for (const d of decks.filter((x) => x.status === "approved" && !x.file)) {
    const out = path.join(DIR, `${d.id}.pdf`);
    if (existsSync(out)) {
      console.log(`${d.id}: have it`);
      continue;
    }
    if (!d.url) {
      console.log(`${d.id}: no direct URL — save the PDF from ${d.page ?? "its page"} as evals/decks/${d.id}.pdf`);
      continue;
    }
    try {
      const res = await fetch(d.url, { headers: { "user-agent": "deal-analyst-evals/1.0" }, redirect: "follow" });
      const buf = Buffer.from(await res.arrayBuffer());
      if (!res.ok || buf.subarray(0, 4).toString() !== "%PDF") throw new Error(res.ok ? "not a PDF (login page?)" : `HTTP ${res.status}`);
      writeFileSync(out, buf);
      console.log(`${d.id}: saved (${Math.round(buf.length / 1024)} kB)`);
    } catch (e) {
      console.log(`${d.id}: ${(e as Error).message} — save the PDF from ${d.page ?? d.url} as evals/decks/${d.id}.pdf`);
    }
  }
}

main();
