"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

async function call(url: string, init: RequestInit): Promise<Record<string, unknown>> {
  let res: Response | undefined;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      res = await fetch(url, init);
      if (res.status < 500) break; // retry only network errors and server hiccups
    } catch {
      if (attempt === 2) throw new Error("Network error; check your connection and try again");
    }
  }
  const body = await res!.json().catch(() => ({}));
  if (!res!.ok) throw new Error((body.error as string) ?? `Request failed (${res!.status})`);
  return body;
}

export function UploadForm({ needsCode }: { needsCode: boolean }) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!file) return;
    // Read the inputs at submit time: autofilled values don't always reach React state.
    const form = new FormData(e.currentTarget);
    const company = String(form.get("company") ?? "").trim();
    const code = String(form.get("code") ?? "").trim() || undefined;
    setError(null);
    try {
      setStatus("Creating the deal…");
      const created = await call("/api/deals", { method: "POST", body: JSON.stringify({ company, filename: file.name, size: file.size, code }) });
      const dealId = created.dealId as string;
      const chunk = created.chunkBytes as number;
      const parts = created.parts as number;

      // Pieces go through this site (not straight to storage), each under Vercel's request limit.
      for (let i = 0; i < parts; i++) {
        setStatus(parts > 1 ? `Uploading the deck (${i + 1}/${parts})…` : "Uploading the deck…");
        await call(`/api/deals/${dealId}/upload?part=${i}`, {
          method: "PUT",
          headers: { "content-type": "application/octet-stream", ...(code ? { "x-upload-code": code } : {}) },
          body: file.slice(i * chunk, (i + 1) * chunk),
        });
      }

      setStatus("Starting the analysis…");
      await call(`/api/deals/${dealId}/start`, { method: "POST", body: JSON.stringify({ code, parts }) });
      router.push(`/deals/${dealId}`);
    } catch (err) {
      setError((err as Error).message);
      setStatus(null);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" autoComplete="off">
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Company name
        <Input name="company" required maxLength={120} placeholder="Acme Robotics" />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Pitch deck (PDF or PPTX, up to 50 MB)
        <Input required type="file" accept=".pdf,.pptx,application/pdf,application/vnd.openxmlformats-officedocument.presentationml.presentation" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      </label>
      {needsCode && (
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Access code
          {/* new-password stops browsers filling in an old saved code */}
          <Input name="code" required type="password" autoComplete="new-password" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
          <span className="text-xs font-normal text-muted-foreground">Uploads are limited while the free demo has no sign-in.</span>
        </label>
      )}
      <Button type="submit" disabled={!!status || !file}>
        {status ? (
          <>
            <Loader2 className="size-4 animate-spin" aria-hidden /> {status}
          </>
        ) : (
          "Analyse deck"
        )}
      </Button>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}
