"use client";

import { useRef, useState } from "react";
import { Loader2, Search, Send, Sparkles } from "lucide-react";
import { CitedMarkdown, SourceList } from "@/components/memo-view";
import { Button } from "@/components/ui/button";
import type { Source } from "@/lib/citations";

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  sources: Source[];
}

const TOOL_LABEL: Record<string, string> = {
  search_evidence: "Searching the deck, web research and fund memory",
  get_slide: "Reading a slide",
  get_past_memo: "Opening a past memo",
  web_search: "Searching the web",
};

const SUGGESTIONS = ["Which numbers in the deck don't add up?", "How does this compare with our past deals?", "What should we ask the founders about traction?"];

export function DealChat({ dealId, initial, saved, limitNote }: { dealId: string; initial: ChatMessage[]; saved: boolean; limitNote: string }) {
  const [messages, setMessages] = useState(initial);
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [steps, setSteps] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);

  async function ask(q: string) {
    q = q.trim();
    if (!q || busy) return;
    setBusy(true);
    setError(null);
    setSteps([]);
    setQuestion("");
    const history = messages.slice(-6).map((m) => ({ role: m.role, text: m.text }));
    setMessages((m) => [...m, { id: `u${Date.now()}`, role: "user", text: q, sources: [] }]);
    try {
      const res = await fetch(`/api/deals/${dealId}/chat`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question: q, history }) });
      if (!res.ok || !res.body) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error ?? `Request failed (${res.status})`);
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines.filter(Boolean)) {
          const e = JSON.parse(line);
          if (e.type === "tool") setSteps((s) => [...s, TOOL_LABEL[e.name] ?? e.name]);
          if (e.type === "answer") setMessages((m) => [...m, { id: `a${Date.now()}`, role: "assistant", text: e.text, sources: e.sources }]);
          if (e.type === "error") throw new Error(e.error);
        }
      }
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
    setSteps([]);
    setTimeout(() => end.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 50);
  }

  return (
    <div className="flex flex-col gap-4">
      {messages.length === 0 && (
        <div className="flex flex-col items-center gap-4 rounded-2xl border border-dashed bg-card/50 px-5 py-8 text-center">
          <span className="grid size-10 place-items-center rounded-full bg-ink-soft text-primary">
            <Sparkles className="size-5" aria-hidden />
          </span>
          <div>
            <p className="font-medium">Ask anything about this deal</p>
            <p className="mt-1 text-sm text-muted-foreground">Answers search the deck, saved web pages and your fund&apos;s past memos, and cite each one.</p>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            {SUGGESTIONS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => ask(s)}
                disabled={busy}
                className="rounded-full border bg-card px-3 py-1.5 text-sm text-foreground/85 shadow-sm transition-all hover:-translate-y-px hover:border-primary/40 hover:text-primary hover:shadow-md disabled:opacity-50"
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      )}
      <ol className="flex flex-col gap-4">
        {messages.map((m) => (
          <li key={m.id} className={m.role === "user" ? "flex justify-end" : "flex gap-3"}>
            {m.role === "user" ? (
              <span className="animate-in fade-in slide-in-from-bottom-1 rounded-2xl rounded-br-md bg-primary px-4 py-2.5 text-sm text-primary-foreground shadow-sm duration-300 sm:max-w-[80%]">{m.text}</span>
            ) : (
              <>
                <span className="mt-1 grid size-7 shrink-0 place-items-center rounded-lg bg-ink-soft text-primary" aria-hidden>
                  <Sparkles className="size-3.5" />
                </span>
                <div className="animate-in fade-in slide-in-from-bottom-1 flex min-w-0 flex-1 flex-col gap-2 rounded-2xl rounded-tl-md border bg-card p-4 text-sm leading-6 shadow-sm duration-300">
                  <CitedMarkdown text={m.text} sources={m.sources} prefix={`chat-${m.id}`} />
                  {m.sources.length > 0 && (
                    <details className="group border-t pt-2">
                      <summary className="cursor-pointer list-none text-xs text-muted-foreground hover:text-foreground">
                        <span className="inline-block transition-transform group-open:rotate-90">›</span> Sources ({m.sources.length})
                      </summary>
                      <div className="mt-2">
                        <SourceList sources={m.sources} prefix={`chat-${m.id}`} />
                      </div>
                    </details>
                  )}
                </div>
              </>
            )}
          </li>
        ))}
      </ol>
      {busy && (
        <div className="flex gap-3" role="status">
          <span className="mt-1 grid size-7 shrink-0 place-items-center rounded-lg bg-ink-soft text-primary" aria-hidden>
            <Sparkles className="size-3.5" />
          </span>
          <div className="flex flex-col gap-1.5 rounded-2xl rounded-tl-md border bg-card px-4 py-3 text-sm text-muted-foreground shadow-sm">
            <span className="flex items-center gap-2">
              <span className="flex gap-1" aria-hidden>
                <span className="typing-dot size-1.5 rounded-full bg-primary" />
                <span className="typing-dot size-1.5 rounded-full bg-primary [animation-delay:150ms]" />
                <span className="typing-dot size-1.5 rounded-full bg-primary [animation-delay:300ms]" />
              </span>
              Thinking…
            </span>
            {steps.map((s, i) => (
              <span key={i} className="animate-in fade-in flex items-center gap-2 text-xs duration-300">
                <Search className="size-3" aria-hidden /> {s}
              </span>
            ))}
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="rounded-lg border border-contradicted/25 bg-contradicted-soft px-3 py-2 text-sm text-contradicted">
          {error}
        </p>
      )}
      <div ref={end} />
      <form
        className="flex items-center gap-2 rounded-2xl border bg-card p-1.5 shadow-sm transition-shadow focus-within:border-primary/40 focus-within:ring-4 focus-within:ring-primary/10"
        onSubmit={(e) => {
          e.preventDefault();
          ask(question);
        }}
      >
        <label className="sr-only" htmlFor="chat-q">
          Ask a question about this deal
        </label>
        <input
          id="chat-q"
          className="h-9 min-w-0 flex-1 bg-transparent px-3 text-sm outline-none placeholder:text-muted-foreground/80"
          placeholder="Ask about this deal, the evidence or your past deals…"
          maxLength={1000}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          disabled={busy}
        />
        <Button type="submit" size="icon" className="rounded-xl" disabled={busy || question.trim().length < 2} aria-label="Ask">
          {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Send className="size-4" aria-hidden />}
        </Button>
      </form>
      <p className="text-xs text-muted-foreground">
        Answers cite the deck, saved web pages and your fund&apos;s memos; uncited statements are removed. {limitNote}{" "}
        {saved ? "Questions are saved for your workspace." : "Demo questions aren't saved."} Questions go to Google&apos;s free Gemini tier; don&apos;t include confidential details.
      </p>
    </div>
  );
}
