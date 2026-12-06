"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DIMENSIONS, type Thesis } from "@/lib/schemas/thesis";

const area = "min-h-24 w-full rounded-md border bg-background px-3 py-2 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50";
const lines = (s: string) => s.split("\n").map((l) => l.replace(/^[-*•]\s*/, "").trim()).filter(Boolean);
const DIM_LABEL: Record<string, string> = { team: "Team", market: "Market", product: "Product", traction: "Traction", thesis_fit: "Thesis fit" };

async function send(url: string, method: string, body?: unknown) {
  const res = await fetch(url, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? `Request failed (${res.status})`);
  return json;
}

export function ThesisEditor({ initial }: { initial: Thesis }) {
  const router = useRouter();
  const [t, setT] = useState(initial);
  const [paste, setPaste] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const list = (k: "stages" | "sectors" | "geographies" | "must_haves" | "nice_to_haves" | "red_flags") => ({
    value: t[k].join("\n"),
    onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => setT({ ...t, [k]: e.target.value.split("\n") }),
  });
  const clean = (x: Thesis): Thesis => ({
    ...x,
    stages: lines(x.stages.join("\n")),
    sectors: lines(x.sectors.join("\n")),
    geographies: lines(x.geographies.join("\n")),
    must_haves: lines(x.must_haves.join("\n")),
    nice_to_haves: lines(x.nice_to_haves.join("\n")),
    red_flags: lines(x.red_flags.join("\n")),
  });

  async function fill() {
    setBusy("parse");
    setMsg(null);
    try {
      const r = await send("/api/fund/thesis/parse", "POST", { text: paste });
      setT(r.thesis);
      setMsg({ ok: true, text: "Form filled from your text. Review it, then save." });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    }
    setBusy(null);
  }

  async function save() {
    setBusy("save");
    setMsg(null);
    try {
      await send("/api/fund/thesis", "PUT", clean(t));
      setMsg({ ok: true, text: "Thesis saved. New analyses use it." });
      router.refresh();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    }
    setBusy(null);
  }

  return (
    <div className="flex flex-col gap-5">
      <details className="rounded-lg border p-3">
        <summary className="cursor-pointer text-sm font-medium">Fill the form from your thesis text</summary>
        <div className="mt-3 flex flex-col gap-2">
          <textarea className={area} rows={6} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="Paste your fund's thesis or LP-deck text…" />
          <Button type="button" variant="outline" className="w-fit" disabled={!!busy || paste.trim().length < 40} onClick={fill}>
            {busy === "parse" ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null} Extract
          </Button>
        </div>
      </details>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Fund name
          <Input value={t.fund_name} onChange={(e) => setT({ ...t, fund_name: e.target.value })} maxLength={120} />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Cheque min (USD)
            <Input type="number" min={0} value={t.cheque_min_usd ?? ""} onChange={(e) => setT({ ...t, cheque_min_usd: e.target.value === "" ? null : Number(e.target.value) })} />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Cheque max (USD)
            <Input type="number" min={0} value={t.cheque_max_usd ?? ""} onChange={(e) => setT({ ...t, cheque_max_usd: e.target.value === "" ? null : Number(e.target.value) })} />
          </label>
        </div>
      </div>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Focus
        <textarea className={area} rows={2} value={t.focus} maxLength={600} onChange={(e) => setT({ ...t, focus: e.target.value })} />
      </label>
      <div className="grid gap-4 sm:grid-cols-3">
        {(["stages", "sectors", "geographies"] as const).map((k) => (
          <label key={k} className="flex flex-col gap-1.5 text-sm font-medium capitalize">
            {k} <span className="text-xs font-normal text-muted-foreground">one per line</span>
            <textarea className={area} rows={3} {...list(k)} />
          </label>
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {(
          [
            ["must_haves", "Must-haves"],
            ["nice_to_haves", "Nice-to-haves"],
            ["red_flags", "Red flags"],
          ] as const
        ).map(([k, label]) => (
          <label key={k} className="flex flex-col gap-1.5 text-sm font-medium">
            {label} <span className="text-xs font-normal text-muted-foreground">one per line</span>
            <textarea className={area} rows={6} {...list(k)} />
          </label>
        ))}
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium">Score weights</legend>
        <p className="text-xs text-muted-foreground">How much each dimension counts in the overall score. Saved scaled to 100%.</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {DIMENSIONS.map((d) => (
            <label key={d} className="flex flex-col gap-1 text-xs">
              {DIM_LABEL[d]}
              <Input type="number" min={0} max={1} step={0.05} value={t.weights[d]} onChange={(e) => setT({ ...t, weights: { ...t.weights, [d]: Math.max(0, Number(e.target.value) || 0) } })} />
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" onClick={save} disabled={!!busy}>
          {busy === "save" ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null} Save thesis
        </Button>
        {msg && (
          <p role={msg.ok ? "status" : "alert"} className={`text-sm ${msg.ok ? "text-emerald-700 dark:text-emerald-400" : "text-destructive"}`}>
            {msg.text}
          </p>
        )}
      </div>
    </div>
  );
}

export function FundDocForm() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState("");

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (f) setText((await f.text()).slice(0, 60_000));
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    setBusy(true);
    setError(null);
    try {
      await send("/api/fund/documents", "POST", {
        kind: fd.get("kind"),
        title: fd.get("title"),
        company: fd.get("company") || null,
        date: fd.get("date") || null,
        decision: fd.get("decision") || null,
        text,
      });
      form.reset();
      setText("");
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  const select = "h-9 rounded-md border bg-background px-2 text-sm";
  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Title
          <Input name="title" required maxLength={200} placeholder="Acme — investment memo" />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Company
          <Input name="company" maxLength={120} placeholder="Acme" />
        </label>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Kind
          <select name="kind" className={select} defaultValue="past_memo">
            <option value="past_memo">Past memo</option>
            <option value="ic_note">IC note</option>
            <option value="thesis">Thesis text</option>
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Decision
          <select name="decision" className={select} defaultValue="">
            <option value="">—</option>
            <option value="invested">Invested</option>
            <option value="passed">Passed</option>
            <option value="other">Other</option>
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Date
          <Input name="date" type="date" />
        </label>
      </div>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Text <span className="text-xs font-normal text-muted-foreground">paste, or load a .md / .txt file</span>
        <textarea className={area} rows={8} required minLength={50} maxLength={60_000} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <Input type="file" accept=".md,.txt,text/plain,text/markdown" onChange={onFile} className="w-fit" />
      <Button type="submit" disabled={busy || text.trim().length < 50} className="w-fit">
        {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null} Add to fund memory
      </Button>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}

export function DeleteDocButton({ id, title }: { id: string; title: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      type="button"
      size="icon"
      variant="ghost"
      aria-label={`Delete ${title}`}
      disabled={busy}
      onClick={async () => {
        if (!confirm(`Delete "${title}" from fund memory?`)) return;
        setBusy(true);
        await send(`/api/fund/documents/${id}`, "DELETE").catch((e) => alert((e as Error).message));
        setBusy(false);
        router.refresh();
      }}
    >
      <Trash2 className="size-4" aria-hidden />
    </Button>
  );
}
