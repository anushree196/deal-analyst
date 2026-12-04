// Generates the SYNTHETIC demo fund documents (thesis + past memos + IC notes) from
// data/demo/_facts.yaml with Gemini. Existing files are kept unless --force.
// Run: pnpm tsx scripts/generate-demo-data.ts [--force]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parse, stringify } from "yaml";

const ROOT = path.resolve(__dirname, "..");
if (existsSync(path.join(ROOT, ".env.local"))) process.loadEnvFile(path.join(ROOT, ".env.local"));

interface PastDeal {
  name: string;
  kind: "past_memo" | "ic_note";
  date: string;
  title?: string;
  decision?: string;
  [k: string]: unknown;
}

const facts = parse(readFileSync(path.join(ROOT, "data/demo/_facts.yaml"), "utf8")) as {
  fund: Record<string, unknown> & { name: string; as_of: string };
  past_deals: PastDeal[];
};

const SYSTEM = `You write realistic internal documents for a fictional venture fund, for a software demo.
Everything is SYNTHETIC: use only the facts given, invent no new numbers, people or companies beyond what the facts imply.
Write in plain, concise English as a seed-stage investor would. Markdown with ## headings. No preamble, no closing remarks.
Assess people only on professional evidence (roles, what they built, outcomes); never mention schools, age, gender or nationality.`;

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function frontMatter(meta: Record<string, unknown>) {
  return `---\n${stringify({ ...meta, synthetic: true }).trim()}\n---\n\n> SYNTHETIC demo document — fictional fund, companies and people.\n\n`;
}

async function main() {
  const { generate } = await import("../lib/llm");
  const force = process.argv.includes("--force");
  const outDir = path.join(ROOT, "data/demo");
  mkdirSync(path.join(outDir, "memos"), { recursive: true });

  const jobs: Array<{ file: string; meta: Record<string, unknown>; prompt: string }> = [];
  jobs.push({
    file: path.join(outDir, "thesis.md"),
    meta: { title: `${facts.fund.name} — investment thesis`, kind: "thesis", date: facts.fund.as_of },
    prompt: `Write the investment thesis document for ${facts.fund.name} (about 450 words). Sections: Focus, What we invest in, Must-haves, Nice-to-haves, Red flags, How we weigh a deal (use the weights as percentages), Cheque and ownership.\n\nFacts:\n${stringify(facts.fund)}`,
  });
  for (const d of facts.past_deals) {
    const isMemo = d.kind === "past_memo";
    jobs.push({
      file: path.join(outDir, "memos", `${d.date}-${slug(d.name)}-${isMemo ? "memo" : "ic"}.md`),
      meta: {
        title: d.title ?? `${d.name} — ${d.decision === "invested" ? "investment" : "decision"} memo`,
        kind: d.kind,
        date: d.date,
        company: d.name,
        ...(d.decision ? { decision: d.decision } : {}),
      },
      prompt: isMemo
        ? `Write ${facts.fund.name}'s deal memo for ${d.name} (about 350 words), dated ${d.date}. Sections: Summary, Company, Metrics (a small table), Team, Thesis fit, ${d.decision === "invested" ? "Why we invested, Risks" : "Why we passed, What would change our mind"}, Decision. Partners: ${(facts.fund.partners as string[]).join("; ")}.\n\nFacts:\n${stringify(d)}`
        : `Write the investment committee notes "${d.title}" for ${facts.fund.name} (about 250 words), dated ${d.date}. Bullet points of who said what (partners: ${(facts.fund.partners as string[]).join("; ")}), then Outcome.\n\nFacts:\n${stringify(d)}`,
    });
  }

  for (const job of jobs) {
    if (existsSync(job.file) && !force) {
      console.log(`skip ${path.relative(ROOT, job.file)}`);
      continue;
    }
    const res = await generate({ system: SYSTEM, prompt: job.prompt, temperature: 0.4 });
    writeFileSync(job.file, frontMatter(job.meta) + res.text.trim() + "\n");
    console.log(`wrote ${path.relative(ROOT, job.file)} (${res.model})`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
