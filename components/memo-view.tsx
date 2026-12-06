import ReactMarkdown from "react-markdown";
import { safeUrl } from "@/lib/utils";
import remarkGfm from "remark-gfm";
import type { Source } from "@/lib/citations";

/** [S3] → a chip linking to the source list below (tap on a phone jumps there; hover shows the title). */
function linkCitations(md: string): string {
  return md.replace(/\[(S\d+)\]/g, "[$1](#src-$1)");
}

export function CitationChip({ id, source, prefix = "src" }: { id: string; source?: Source; prefix?: string }) {
  return (
    <a
      href={`#${prefix}-${id}`}
      title={source ? `${source.title}${source.url ? ` — ${source.url}` : ""}` : "Unknown source"}
      className="mx-0.5 inline-flex items-center rounded border bg-muted px-1 align-baseline font-mono text-[0.7rem] leading-4 text-foreground no-underline hover:bg-accent"
    >
      {id}
    </a>
  );
}

export function SourceList({ sources, prefix = "src" }: { sources: Source[]; prefix?: string }) {
  return (
    <ol className="flex flex-col gap-2">
      {sources.map((s) => (
        <li key={s.id} id={`${prefix}-${s.id}`} className="scroll-mt-20 rounded-lg border p-3 text-sm target:border-primary target:ring-2 target:ring-primary/30">
          <div className="flex flex-wrap items-baseline gap-2">
            <span className="font-mono text-xs">{s.id}</span>
            {s.url ? (
              <a href={safeUrl(s.url)} target="_blank" rel="noopener noreferrer nofollow" className="font-medium break-words hover:underline">
                {s.title}
              </a>
            ) : (
              <span className="font-medium">{s.title}</span>
            )}
            {s.date && <span className="text-xs text-muted-foreground">{s.date.slice(0, 10)}</span>}
          </div>
          <p className="mt-1 line-clamp-4 whitespace-pre-line text-muted-foreground">{s.text}</p>
        </li>
      ))}
    </ol>
  );
}

export function MemoView({ body, sources }: { body: string; sources: Source[] }) {
  const byId = new Map(sources.map((s) => [s.id, s]));
  return (
    <article className="flex min-w-0 flex-col gap-3 text-sm leading-6 sm:text-base">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          // Demoted one level: the page already has its own h1.
          h1: ({ children }) => <h2 className="text-2xl font-semibold tracking-tight">{children}</h2>,
          h2: ({ children }) => <h3 className="mt-4 text-lg font-semibold">{children}</h3>,
          blockquote: ({ children }) => <blockquote className="rounded-lg border-l-4 border-amber-400 bg-amber-50 px-3 py-2 text-amber-950 dark:bg-amber-950 dark:text-amber-50">{children}</blockquote>,
          ul: ({ children }) => <ul className="list-disc space-y-1 pl-6">{children}</ul>,
          table: ({ children }) => (
            <div className="max-w-full overflow-x-auto rounded-lg border">
              <table className="w-full min-w-[36rem] border-collapse text-sm">{children}</table>
            </div>
          ),
          th: ({ children }) => <th className="border-b bg-muted px-2 py-1.5 text-left font-medium">{children}</th>,
          td: ({ children }) => <td className="border-b px-2 py-1.5 align-top">{children}</td>,
          a: ({ href, children }) => {
            const m = /^#src-(S\d+)$/.exec(href ?? "");
            if (m) return <CitationChip id={m[1]} source={byId.get(m[1])} />;
            return (
              <a href={safeUrl(href)} target="_blank" rel="noopener noreferrer nofollow" className="underline">
                {children}
              </a>
            );
          },
        }}
      >
        {linkCitations(body)}
      </ReactMarkdown>
      <h2 className="mt-4 text-lg font-semibold">Sources</h2>
      <SourceList sources={sources} />
    </article>
  );
}

/** Plain text with [S#] citations rendered as chips (anchors scoped by `prefix`). */
export function CitedText({ text, sources, prefix }: { text: string; sources: Source[]; prefix: string }) {
  const byId = new Map(sources.map((s) => [s.id, s]));
  return (
    <>
      {text.split(/(\[S\d+\])/g).map((part, i) => {
        const m = /^\[(S\d+)\]$/.exec(part);
        return m ? <CitationChip key={i} id={m[1]} source={byId.get(m[1])} prefix={prefix} /> : part;
      })}
    </>
  );
}

/** Short markdown (lists, bold, links) with [S#] chips, for chat answers. */
export function CitedMarkdown({ text, sources, prefix }: { text: string; sources: Source[]; prefix: string }) {
  const byId = new Map(sources.map((s) => [s.id, s]));
  return (
    <div className="flex flex-col gap-2">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          p: ({ children }) => <p>{children}</p>,
          ul: ({ children }) => <ul className="list-disc space-y-1 pl-5">{children}</ul>,
          ol: ({ children }) => <ol className="list-decimal space-y-1 pl-5">{children}</ol>,
          h1: ({ children }) => <p className="font-semibold">{children}</p>,
          h2: ({ children }) => <p className="font-semibold">{children}</p>,
          h3: ({ children }) => <p className="font-semibold">{children}</p>,
          a: ({ href, children }) => {
            const m = /^#src-(S\d+)$/.exec(href ?? "");
            if (m) return <CitationChip id={m[1]} source={byId.get(m[1])} prefix={prefix} />;
            return (
              <a href={safeUrl(href)} target="_blank" rel="noopener noreferrer nofollow" className="underline">
                {children}
              </a>
            );
          },
        }}
      >
        {linkCitations(text)}
      </ReactMarkdown>
    </div>
  );
}
