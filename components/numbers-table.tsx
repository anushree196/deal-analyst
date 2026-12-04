"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Pencil, RotateCcw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { FIELD_KEYS, FIELD_LABELS, type CheckedField, type FieldKey } from "@/lib/schemas/deal";

export type NumberRow = (CheckedField & { edited?: boolean }) | null;

interface Props {
  dealId: string;
  fields: Record<FieldKey, NumberRow>;
  extracted: Record<FieldKey, CheckedField | null>;
  editable: boolean;
}

function problem(f: CheckedField): string | null {
  const g = f.grounding;
  if (g.status === "wrong_slide") return `Quote found on slide ${g.found_on}, not slide ${f.slide}`;
  if (g.status === "not_found") return `Quote not found on slide ${f.slide}`;
  if (g.status === "partial") return "Quote only partly matches the slide";
  if (!g.value_in_quote) return "Value is not in the quote";
  return null;
}

const CONF: Record<string, string> = {
  high: "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950 dark:text-emerald-200 dark:border-emerald-900",
  medium: "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950 dark:text-amber-200 dark:border-amber-900",
  low: "bg-red-50 text-red-800 border-red-200 dark:bg-red-950 dark:text-red-200 dark:border-red-900",
};

export function NumbersTable({ dealId, fields, extracted, editable }: Props) {
  const router = useRouter();
  const [editing, setEditing] = useState<FieldKey | null>(null);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(field: FieldKey, body: object) {
    setSaving(true);
    setError(null);
    const res = await fetch(`/api/deals/${dealId}/numbers`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ field, ...body }),
    });
    setSaving(false);
    if (!res.ok) {
      setError((await res.json().catch(() => ({}))).error ?? "Could not save");
      return;
    }
    setEditing(null);
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-2">
      {error && <p className="text-sm text-destructive">{error}</p>}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-40">Field</TableHead>
            <TableHead>Value</TableHead>
            <TableHead className="w-20">Slide</TableHead>
            <TableHead>Quote from the deck</TableHead>
            <TableHead className="w-24">Confidence</TableHead>
            {editable && <TableHead className="w-20" />}
          </TableRow>
        </TableHeader>
        <TableBody>
          {FIELD_KEYS.map((key) => {
            const f = fields[key];
            const orig = extracted[key];
            const warn = f && !f.edited ? problem(f) : null;
            return (
              <TableRow key={key} className="align-top">
                <TableCell className="font-medium">{FIELD_LABELS[key]}</TableCell>
                <TableCell className="whitespace-normal">
                  {editing === key ? (
                    <form
                      className="flex gap-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        save(key, { value_text: draft });
                      }}
                    >
                      <Input value={draft} onChange={(e) => setDraft(e.target.value)} autoFocus aria-label={`New value for ${FIELD_LABELS[key]}`} />
                      <Button size="sm" type="submit" disabled={saving || !draft.trim()}>
                        Save
                      </Button>
                      <Button size="sm" variant="ghost" type="button" onClick={() => setEditing(null)}>
                        Cancel
                      </Button>
                    </form>
                  ) : f ? (
                    <div className="flex flex-col gap-1">
                      <span>
                        {f.value_text}
                        {f.period && <span className="text-muted-foreground"> · {f.period}</span>}
                      </span>
                      {f.edited && orig && <span className="text-xs text-muted-foreground">Edited (deck said {orig.value_text})</span>}
                      {f.edited && !orig && <span className="text-xs text-muted-foreground">Added by hand</span>}
                      {f.conflict && !f.edited && (
                        <span className="flex items-start gap-1 text-xs text-red-700 dark:text-red-300">
                          <AlertTriangle className="mt-0.5 size-3 shrink-0" aria-hidden />
                          Deck disagrees: {f.other_mentions.map((m) => `${m.value_text} on slide ${m.slide}`).join(", ")}
                        </span>
                      )}
                      {warn && (
                        <span className="flex items-start gap-1 text-xs text-amber-700 dark:text-amber-300">
                          <AlertTriangle className="mt-0.5 size-3 shrink-0" aria-hidden />
                          {warn}
                        </span>
                      )}
                    </div>
                  ) : (
                    <span className="text-muted-foreground">Not in deck</span>
                  )}
                </TableCell>
                <TableCell>{f && f.slide > 0 ? <Badge variant="outline">S{f.slide}</Badge> : null}</TableCell>
                <TableCell className="max-w-md whitespace-normal text-sm text-muted-foreground">{f?.quote ? `“${f.quote}”` : null}</TableCell>
                <TableCell>{f ? <Badge variant="outline" className={CONF[f.confidence]}>{f.confidence}</Badge> : null}</TableCell>
                {editable && (
                  <TableCell className="text-right">
                    {f?.edited ? (
                      <Button size="icon" variant="ghost" aria-label={`Undo edit to ${FIELD_LABELS[key]}`} disabled={saving} onClick={() => save(key, { reset: true })}>
                        <RotateCcw className="size-4" />
                      </Button>
                    ) : (
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={`Edit ${FIELD_LABELS[key]}`}
                        onClick={() => {
                          setEditing(key);
                          setDraft(f?.value_text ?? "");
                        }}
                      >
                        <Pencil className="size-4" />
                      </Button>
                    )}
                  </TableCell>
                )}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
