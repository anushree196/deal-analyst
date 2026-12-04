// Tiny in-memory stand-in for the parts of supabase-js the pipeline uses (offline tests only).
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

type Row = Record<string, unknown>;

class Query implements PromiseLike<{ data: unknown; error: null }> {
  private filters: Array<(r: Row) => boolean> = [];
  private op: "select" | "update" | "delete" | "insert" = "select";
  private patch: Row = {};
  private rows: Row[] = [];
  private returning = false;
  private singleMode: "one" | "maybe" | null = null;
  private orderBy: { col: string; asc: boolean } | null = null;
  private max: number | null = null;

  constructor(private table: Row[]) {}

  select() {
    this.returning = true;
    return this;
  }
  insert(rows: Row | Row[]) {
    this.op = "insert";
    this.rows = (Array.isArray(rows) ? rows : [rows]).map((r) => ({ id: randomUUID(), created_at: new Date().toISOString(), ...r }));
    return this;
  }
  update(patch: Row) {
    this.op = "update";
    this.patch = patch;
    return this;
  }
  delete() {
    this.op = "delete";
    return this;
  }
  eq(col: string, v: unknown) {
    this.filters.push((r) => r[col] === v);
    return this;
  }
  in(col: string, vs: unknown[]) {
    this.filters.push((r) => vs.includes(r[col]));
    return this;
  }
  order(col: string, o?: { ascending?: boolean }) {
    this.orderBy = { col, asc: o?.ascending ?? true };
    return this;
  }
  limit(n: number) {
    this.max = n;
    return this;
  }
  maybeSingle() {
    this.singleMode = "maybe";
    return this;
  }
  singleRow() {
    this.singleMode = "one";
    return this;
  }

  private exec(): unknown {
    let out: Row[];
    if (this.op === "insert") {
      this.table.push(...this.rows);
      out = this.rows;
    } else {
      const hit = this.table.filter((r) => this.filters.every((f) => f(r)));
      if (this.op === "update") hit.forEach((r) => Object.assign(r, this.patch));
      if (this.op === "delete") for (const r of hit) this.table.splice(this.table.indexOf(r), 1);
      out = hit;
    }
    if (this.orderBy) {
      const { col, asc } = this.orderBy;
      out = [...out].sort((a, b) => (String(a[col]) < String(b[col]) ? -1 : 1) * (asc ? 1 : -1));
    }
    if (this.max !== null) out = out.slice(0, this.max);
    if (this.op !== "select" && !this.returning) return null;
    if (this.singleMode) return out[0] ?? null;
    return out.map((r) => ({ ...r }));
  }

  then<T1 = { data: unknown; error: null }, T2 = never>(
    ok?: ((v: { data: unknown; error: null }) => T1 | PromiseLike<T1>) | null,
    fail?: ((e: unknown) => T2 | PromiseLike<T2>) | null,
  ): PromiseLike<T1 | T2> {
    return Promise.resolve({ data: this.exec(), error: null }).then(ok, fail);
  }
}

export function fakeDb(seed: Record<string, Row[]> = {}) {
  const tables: Record<string, Row[]> = { ...seed };
  const client = {
    from(name: string) {
      tables[name] ??= [];
      const q = new Query(tables[name]);
      // supabase-js uses .single(); keep the method name without clashing with the field.
      (q as unknown as { single: () => Query }).single = () => q.singleRow();
      return q;
    },
  };
  return { client: client as unknown as SupabaseClient, tables };
}
