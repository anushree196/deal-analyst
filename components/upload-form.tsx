"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabaseBrowser } from "@/lib/supabase/browser";

export function UploadForm({ needsCode }: { needsCode: boolean }) {
  const router = useRouter();
  const [company, setCompany] = useState("");
  const [code, setCode] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    setError(null);
    try {
      setStatus("Creating the deal…");
      const res = await fetch("/api/deals", {
        method: "POST",
        body: JSON.stringify({ company, filename: file.name, size: file.size, code: code || undefined }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Could not create the deal");

      setStatus("Uploading the deck…");
      const up = await supabaseBrowser().storage.from("uploads").uploadToSignedUrl(body.path, body.token, file, { contentType: file.type || undefined });
      if (up.error) throw new Error(`Upload failed: ${up.error.message}`);

      setStatus("Starting the analysis…");
      const start = await fetch(`/api/deals/${body.dealId}/start`, { method: "POST", body: JSON.stringify({ code: code || undefined }) });
      if (!start.ok) throw new Error((await start.json()).error ?? "Could not start the analysis");
      router.push(`/deals/${body.dealId}`);
    } catch (err) {
      setError((err as Error).message);
      setStatus(null);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Company name
        <Input required maxLength={120} value={company} onChange={(e) => setCompany(e.target.value)} placeholder="Acme Robotics" />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Pitch deck (PDF or PPTX, up to 50 MB)
        <Input required type="file" accept=".pdf,.pptx,application/pdf,application/vnd.openxmlformats-officedocument.presentationml.presentation" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      </label>
      {needsCode && (
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Access code
          <Input required type="password" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} />
          <span className="text-xs font-normal text-muted-foreground">Uploads are limited while the free demo has no sign-in.</span>
        </label>
      )}
      <Button type="submit" disabled={!!status || !file || !company.trim()}>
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
