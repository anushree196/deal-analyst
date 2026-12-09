import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { memoryCacheStore, setCacheStore } from "@/lib/cache";
import { pickUrls, planQueries, relevant, runResearch, type ResearchInputs } from "@/lib/pipeline/research";
import { noSpend, readPages, webSearch } from "@/lib/search";
import type { SearchHit } from "@/lib/web/tavily";
import { fakeDb } from "./fakedb";
import { json, mockFetch, setupEnv } from "./helpers";

let mem: ReturnType<typeof memoryCacheStore>;
beforeEach(() => {
  setupEnv();
  mem = memoryCacheStore();
  setCacheStore(mem);
});
afterEach(() => {
  setCacheStore();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const inputs: ResearchInputs = {
  company: "Buffer",
  oneLiner: "A smarter way to share on social media",
  sector: "social media scheduling",
  geography: null,
  founders: ["Joel Gascoigne", "Leo Widrich"],
  competitors: ["HootSuite", "TweetDeck"],
};

const hit = (url: string, score = 0.8, title = "Buffer raises seed", content = "Buffer, the social media tool"): SearchHit => ({ url, title, content, score });
const body = (init?: RequestInit) => JSON.parse(String(init!.body));
const longText = (s: string) => `${s}\n\n${"Buffer helps teams schedule posts. ".repeat(30)}`;
const embedRoute: [string, (u: string, i?: RequestInit) => Response] = [
  "batchEmbedContents",
  (_u, init) => json({ embeddings: body(init).requests.map(() => ({ values: [1, 0, 0, 0] })) }),
];

describe("query plan", () => {
  it("makes 8 queries over the 4 topics, founder names quoted", () => {
    const q = planQueries(inputs);
    expect(q).toHaveLength(8);
    expect(q.filter((x) => x.topic === "founders").map((x) => x.query)).toEqual([
      '"Joel Gascoigne" Buffer founder background',
      '"Leo Widrich" Buffer founder background',
    ]);
    expect(q.find((x) => x.topic === "competitors" && /vs/.test(x.query))!.query).toBe("HootSuite vs TweetDeck funding");
    expect(q.filter((x) => x.news)).toHaveLength(1);
  });

  it("still covers founders when the deck names nobody", () => {
    const q = planQueries({ ...inputs, founders: [], competitors: [] });
    expect(q.filter((x) => x.topic === "founders")).toHaveLength(2);
    expect(q).toHaveLength(8);
  });
});

describe("URL picking", () => {
  it("drops social sites, low scores and pages that don't name the company; one per host per topic", () => {
    const results = [
      { q: { topic: "company" as const, query: "a" }, hits: [hit("https://techcrunch.com/buffer-seed"), hit("https://techcrunch.com/buffer-2"), hit("https://techcrunch.com/buffer-3", 0.7), hit("https://www.linkedin.com/company/buffer"), hit("https://other.com/x", 0.1), hit("https://unrelated.com/y", 0.9, "Some other startup", "nothing here")] },
      { q: { topic: "market" as const, query: "b" }, hits: [hit("https://techcrunch.com/buffer-seed", 0.9), hit("https://grandview.com/social-media-mgmt", 0.7, "Market size", "no company name needed")] },
    ];
    const chosen = pickUrls(results, inputs);
    expect([...chosen.keys()]).toEqual(["https://techcrunch.com/buffer-seed", "https://grandview.com/social-media-mgmt", "https://techcrunch.com/buffer-2"]);
    expect(chosen.get("https://techcrunch.com/buffer-seed")!.topic).toBe("market"); // first topic in TOPICS order wins
  });

  it("founder pages must tie the person to the company (common names match other people)", () => {
    expect(relevant("founders", "Joel Gascoigne, CEO of Buffer, previously built OnePage", inputs)).toBe(true);
    expect(relevant("founders", "Joel Gascoigne, wedding photographer", inputs)).toBe(false);
    expect(relevant("market", "Social media management market to reach $X", inputs)).toBe(true);
  });
});

describe("cached search with fallback", () => {
  it("searches once per query for 7 days and counts credits", async () => {
    const { calls } = mockFetch([["api.tavily.com/search", () => json({ results: [hit("https://a.com")], usage: { credits: 1 } })]]);
    const spend = noSpend();
    expect(await webSearch("Buffer funding", { spend })).toHaveLength(1);
    expect(await webSearch("  buffer FUNDING ", { spend })).toHaveLength(1); // same key
    expect(calls).toHaveLength(1);
    expect(calls[0].body).toMatchObject({ query: "Buffer funding", search_depth: "basic", include_usage: true });
    expect(spend).toEqual({ tavily: 1, firecrawl: 0 });
  });

  it("falls back to Firecrawl when Tavily is out of credits", async () => {
    vi.stubEnv("FIRECRAWL_API_KEY", "fc-key");
    mockFetch([
      ["api.tavily.com/search", () => json({ detail: "usage limit" }, 432)],
      ["api.firecrawl.dev/v2/search", () => json({ success: true, data: { web: [{ url: "https://b.com", title: "B", description: "Buffer" }] } })],
    ]);
    const spend = noSpend();
    const hits = await webSearch("Buffer", { spend });
    expect(hits[0]).toMatchObject({ url: "https://b.com", title: "B" });
    expect(spend).toEqual({ tavily: 0, firecrawl: 1 });
  });

  it("fails clearly when Tavily fails and there is no backup", async () => {
    mockFetch([["api.tavily.com/search", () => json({ detail: "bad key" }, 401)]]);
    await expect(webSearch("Buffer")).rejects.toThrow(/tavily search 401/);
  });
});

describe("page reading", () => {
  it("extracts in one batch, caches by URL, reads failures with Firecrawl", async () => {
    vi.stubEnv("FIRECRAWL_API_KEY", "fc-key");
    const { calls } = mockFetch([
      ["api.tavily.com/extract", () => json({ results: [{ url: "https://a.com/", raw_content: "page A" }], failed_results: [{ url: "https://b.com" }], usage: { credits: 1 } })],
      ["api.firecrawl.dev/v2/scrape", () => json({ success: true, data: { markdown: "page B", metadata: { title: "B" } } })],
    ]);
    const spend = noSpend();
    const pages = await readPages(["https://a.com", "https://b.com"], spend);
    expect(pages.map((p) => [p.url, p.text])).toEqual([
      ["https://a.com", "page A"], // trailing slash mapped back to the URL we asked for
      ["https://b.com", "page B"],
    ]);
    expect(spend).toEqual({ tavily: 1, firecrawl: 1 });

    const again = await readPages(["https://a.com", "https://b.com"]);
    expect(again).toHaveLength(2);
    expect(calls).toHaveLength(2); // second read came from the cache
  });
});

describe("research stage", () => {
  function seed() {
    return fakeDb({
      deals: [{ id: "deal", team_id: "team", company_name: "Buffer", sector: null, geography: null }],
      extractions: [
        {
          deal_id: "deal",
          created_at: "2026-12-05",
          edited_json: null,
          json: {
            fields: { one_liner: { value_text: "A smarter way to share on social media" }, sector: { value_text: "social media scheduling" } },
            team: [{ name: "Joel Gascoigne" }, { name: "Leo Widrich" }],
            competitors: [{ name: "HootSuite" }],
            claims: [],
            warnings: [],
          },
        },
      ],
      documents: [{ id: "old", deal_id: "deal", kind: "web_page", url: "https://stale.com" }],
    });
  }

  function routes() {
    let n = 0;
    return [
      [
        "api.tavily.com/search",
        (_u: string, init?: RequestInit) => {
          const q = body(init).query as string;
          n++;
          const topicHits = /Gascoigne|Widrich/.test(q)
            ? [hit(`https://founders${n}.com/joel`, 0.8, "Joel Gascoigne, Buffer CEO", "Buffer founder")]
            : /market|industry/.test(q)
              ? [hit(`https://market${n}.com/report`, 0.7, "Social media management market", "size and growth")]
              : [hit(`https://news${n}.com/buffer`, 0.75), hit("https://www.linkedin.com/company/buffer", 0.99)];
          return json({ results: topicHits, usage: { credits: 1 } });
        },
      ],
      [
        "api.tavily.com/extract",
        (_u: string, init?: RequestInit) => {
          const urls = body(init).urls as string[];
          return json({
            results: urls.map((url) => ({ url, raw_content: url.includes("news8") ? "too short" : longText(`# ${url}`) })),
            usage: { credits: Math.ceil(urls.length / 5) },
          });
        },
      ],
      embedRoute,
    ] as Array<[string, (u: string, i?: RequestInit) => Response]>;
  }

  it("saves relevant pages as web_page documents with chunks, within the credit budget", async () => {
    const { client, tables } = seed();
    const { calls } = mockFetch(routes());
    const r = await runResearch(client, { teamId: "team", dealId: "deal" });

    expect(r.queries).toBe(8);
    expect(r.spend.tavily).toBeLessThanOrEqual(15);
    expect(calls.filter((c) => c.url.includes("extract"))).toHaveLength(1);
    expect(r.pages.some((p) => p.url.includes("linkedin"))).toBe(false);
    expect(r.pages.some((p) => p.url.includes("news8"))).toBe(false); // too short to keep
    expect(new Set(r.pages.map((p) => p.topic))).toEqual(new Set(["founders", "market", "competitors", "company"]));

    const docs = tables.documents.filter((d) => d.kind === "web_page");
    expect(docs.some((d) => d.id === "old")).toBe(false); // earlier pages replaced
    expect(docs).toHaveLength(r.pages.length);
    expect(docs.every((d) => d.status === "ready" && d.url && d.deal_id === "deal")).toBe(true);
    const chunk = tables.chunks.find((c) => c.char_start === 0)!;
    expect(chunk).toMatchObject({ kind: "web_page", deal_id: "deal", team_id: "team" });
    expect(chunk.metadata).toMatchObject({ url: expect.stringMatching(/^https:/), topic: expect.any(String), fetched_at: expect.any(String) });
  });

  it("a re-run costs no credits (search and pages cached)", async () => {
    const { client } = seed();
    mockFetch(routes());
    await runResearch(client, { teamId: "team", dealId: "deal" });
    const { calls } = mockFetch([embedRoute]);
    const r = await runResearch(client, { teamId: "team", dealId: "deal" });
    expect(r.spend).toEqual({ tavily: 0, firecrawl: 0 });
    expect(r.pages.length).toBeGreaterThan(0);
    expect(calls).toHaveLength(0); // embeddings cached too
  });
});
