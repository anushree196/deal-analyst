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
      className="mx-0.5 inline-flex items-center rounded border border-primary/15 bg-ink-soft px-1 align-baseline font-sans font-mono text-[0.68rem] leading-4 text-primary no-underline transition-colors hover:border-primary/40 hover:bg-primary hover:text-primary-foreground"
    >
      {id}
    </a>
  );
}

export function SourceList({ sources, prefix = "src" }: { sources: Source[]; prefix?: string }) {
  return (
    <ol className="flex flex-col gap-2">
      {sources.map((s) => (
        <li key={s.id} id={`${prefix}-${s.id}`} className="scroll-mt-32 rounded-lg border bg-background/60 p-3 font-sans text-sm transition-shadow target:border-primary target:bg-ink-soft target:ring-2 target:ring-primary/25">
          <div className="flex flex-wrap items-baseline gap-2">
            <span className="rounded bg-ink-soft px-1 font-mono text-xs text-primary">{s.id}</span>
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
    <article className="flex min-w-0 flex-col gap-3.5 font-serif text-[0.98rem] leading-7 text-foreground/90 sm:text-[1.05rem] sm:leading-8">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          // Demoted one level: the page already has its own h1.
          h1: ({ children }) => <h2 className="font-sans text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">{children}</h2>,
          h2: ({ children }) => <h3 className="mt-6 border-t pt-6 font-sans text-lg font-semibold tracking-tight text-foreground">{children}</h3>,
          h3: ({ children }) => <h4 className="mt-3 font-sans font-semibold text-foreground">{children}</h4>,
          blockquote: ({ children }) => <blockquote className="rounded-lg border-l-4 border-primary/50 bg-ink-soft/60 px-4 py-2 font-sans text-sm leading-6 text-foreground/85">{children}</blockquote>,
          ul: ({ children }) => <ul className="list-disc space-y-1.5 pl-6 marker:text-primary/50">{children}</ul>,
          ol: ({ children }) => <ol className="list-decimal space-y-1.5 pl-6 marker:text-primary/60">{children}</ol>,
          strong: ({ children }) => <strong className="font-semibold text-foreground">{children}</strong>,
          table: ({ children }) => (
            <div className="max-w-full overflow-x-auto rounded-lg border font-sans">
              <table className="w-full min-w-[36rem] border-collapse text-sm leading-6">{children}</table>
            </div>
          ),
          th: ({ children }) => <th className="border-b bg-muted/70 px-3 py-2 text-left text-xs font-medium tracking-wide text-muted-foreground uppercase">{children}</th>,
          td: ({ children }) => <td className="border-b px-3 py-2 align-top">{children}</td>,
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
      <h2 className="mt-6 border-t pt-6 font-sans text-lg font-semibold tracking-tight text-foreground">Sources</h2>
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
