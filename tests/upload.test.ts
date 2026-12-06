import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { canUpload } from "@/lib/access";
import { assembleUpload, joinParts, partPath } from "@/lib/upload";

afterEach(() => vi.unstubAllEnvs());

function fakeStorage(files: Map<string, Uint8Array>) {
  const bucket = {
    download: async (p: string) => (files.has(p) ? { data: new Blob([files.get(p)! as BlobPart]), error: null } : { data: null, error: { message: "not found" } }),
    upload: async (p: string, b: Uint8Array, o: { contentType: string }) => {
      files.set(p, b);
      return { error: null, contentType: o.contentType };
    },
    remove: async (ps: string[]) => {
      for (const p of ps) files.delete(p);
      return { error: null };
    },
  };
  return { storage: { from: () => bucket } } as unknown as SupabaseClient;
}

describe("chunked deck upload", () => {
  it("names and joins pieces in order", () => {
    expect(partPath("t/d/deck.pdf", 3)).toBe("t/d/deck.pdf.part03");
    expect([...joinParts([new Uint8Array([1, 2]), new Uint8Array([3])])]).toEqual([1, 2, 3]);
  });

  it("assembles the deck and removes the pieces", async () => {
    const files = new Map([
      ["t/d/deck.pdf.part00", new Uint8Array([37, 80])],
      ["t/d/deck.pdf.part01", new Uint8Array([68, 70])],
    ]);
    expect(await assembleUpload(fakeStorage(files), "t/d/deck.pdf", 2)).toBe(4);
    expect([...files.keys()]).toEqual(["t/d/deck.pdf"]);
    expect([...files.get("t/d/deck.pdf")!]).toEqual([37, 80, 68, 70]);
  });

  it("says which piece is missing", async () => {
    const files = new Map([["t/d/deck.pdf.part00", new Uint8Array([1])]]);
    await expect(assembleUpload(fakeStorage(files), "t/d/deck.pdf", 2)).rejects.toThrow("Upload piece 2 of 2 is missing");
  });
});

describe("access code", () => {
  it("ignores spaces and newlines around the code (env value or phone keyboard)", () => {
    vi.stubEnv("ALLOW_DEMO_EDITS", "");
    vi.stubEnv("UPLOAD_CODE", "blue river 42\n");
    expect(canUpload(" blue river 42 ")).toBe(true);
    expect(canUpload("Blue river 42")).toBe(false); // still case-sensitive
    expect(canUpload("   ")).toBe(false);
  });
});
