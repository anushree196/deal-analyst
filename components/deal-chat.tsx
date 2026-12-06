"use client";

import { useRef, useState } from "react";
import { Loader2, Search, Send } from "lucide-react";
import { CitedText, SourceList } from "@/components/memo-view";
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
        <div className="flex flex-wrap gap-2">
          {SUGGESTIONS.map((s) => (
            <Button key={s} type="button" size="sm" variant="outline" onClick={() => ask(s)} disabled={busy}>
              {s}
            </Button>
          ))}
        </div>
      )}
      <ol className="flex flex-col gap-3">
        {messages.map((m) => (
          <li key={m.id} className={m.role === "user" ? "self-end rounded-lg bg-muted px-3 py-2 text-sm sm:max-w-[80%]" : "flex flex-col gap-2 rounded-lg border p-3 text-sm leading-6"}>
            {m.role === "user" ? (
              m.text
            ) : (
              <>
                <p className="whitespace-pre-line">
                  <CitedText text={m.text} sources={m.sources} prefix={`chat-${m.id}`} />
                </p>
                {m.sources.length > 0 && (
                  <details>
                    <summary className="cursor-pointer text-xs text-muted-foreground">Sources ({m.sources.length})</summary>
                    <div className="mt-2">
                      <SourceList sources={m.sources} prefix={`chat-${m.id}`} />
                    </div>
                  </details>
                )}
              </>
            )}
          </li>
        ))}
      </ol>
      {busy && (
        <div className="flex flex-col gap-1 text-sm text-muted-foreground" role="status">
          <span className="flex items-center gap-2">
            <Loader2 className="size-4 animate-spin" aria-hidden /> Thinking…
          </span>
          {steps.map((s, i) => (
            <span key={i} className="flex items-center gap-2 pl-6 text-xs">
              <Search className="size-3" aria-hidden /> {s}
            </span>
          ))}
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div ref={end} />
      <form
        className="flex gap-2"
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
          className="h-9 min-w-0 flex-1 rounded-md border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          placeholder="Ask about this deal, the evidence or your past deals…"
          maxLength={1000}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          disabled={busy}
        />
        <Button type="submit" disabled={busy || question.trim().length < 2} aria-label="Ask">
          <Send className="size-4" aria-hidden />
        </Button>
      </form>
      <p className="text-xs text-muted-foreground">
        Answers cite the deck, saved web pages and your fund&apos;s memos; uncited statements are removed. {limitNote}{" "}
        {saved ? "Questions are saved for your workspace." : "Demo questions aren't saved."} Questions go to Google&apos;s free Gemini tier; don&apos;t include confidential details.
      </p>
    </div>
  );
}
