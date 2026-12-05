// Key/value cache in the `cache` table (search results, fetched pages, embeddings).
// The store is swappable so tests run offline.
import { supabaseAdmin } from "./supabase/admin";

export interface CacheRow {
  key: string;
  body: unknown;
  fetched_at: string;
}

export interface CacheStore {
  getMany(keys: string[]): Promise<CacheRow[]>;
  upsert(rows: Array<{ key: string; body: unknown }>): Promise<void>;
}

const supabaseStore: CacheStore = {
  async getMany(keys) {
    const out: CacheRow[] = [];
    for (let i = 0; i < keys.length; i += 50) {
      // Keys go in the URL query string; 50 keeps it well under URL length limits.
      const { data, error } = await supabaseAdmin()
        .from("cache")
        .select("key, body, fetched_at")
        .in("key", keys.slice(i, i + 50));
      if (error) throw new Error(`cache read failed: ${error.message}`);
      out.push(...(data as CacheRow[]));
    }
    return out;
  },
  async upsert(rows) {
    if (!rows.length) return;
    const now = new Date().toISOString();
    const { error } = await supabaseAdmin()
      .from("cache")
      .upsert(rows.map((r) => ({ ...r, fetched_at: now })));
    if (error) throw new Error(`cache write failed: ${error.message}`);
  },
};

let store: CacheStore = supabaseStore;

/** Tests: swap in an in-memory store. Pass nothing to restore the database store. */
export function setCacheStore(s?: CacheStore) {
  store = s ?? supabaseStore;
}

export const DAY_MS = 24 * 60 * 60 * 1000;

function fresh(row: CacheRow, maxAgeMs?: number) {
  return maxAgeMs === undefined || Date.now() - new Date(row.fetched_at).getTime() <= maxAgeMs;
}

export async function cacheGetMany<T>(keys: string[], maxAgeMs?: number): Promise<Map<string, T>> {
  const rows = keys.length ? await store.getMany([...new Set(keys)]) : [];
  return new Map(rows.filter((r) => fresh(r, maxAgeMs)).map((r) => [r.key, r.body as T]));
}

export async function cacheSetMany(rows: Array<{ key: string; body: unknown }>) {
  await store.upsert(rows);
}

/** Return the cached value if fresh, otherwise compute, store and return it. */
export async function cached<T>(key: string, maxAgeMs: number | undefined, compute: () => Promise<T>): Promise<T> {
  const hit = (await cacheGetMany<T>([key], maxAgeMs)).get(key);
  if (hit !== undefined) return hit;
  const value = await compute();
  await cacheSetMany([{ key, body: value }]);
  return value;
}

/** In-memory store for tests. */
export function memoryCacheStore(): CacheStore & { rows: Map<string, CacheRow> } {
  const rows = new Map<string, CacheRow>();
  return {
    rows,
    async getMany(keys) {
      return keys.flatMap((k) => (rows.has(k) ? [rows.get(k)!] : []));
    },
    async upsert(list) {
      const now = new Date().toISOString();
      for (const r of list) rows.set(r.key, { key: r.key, body: r.body, fetched_at: now });
    },
  };
}
