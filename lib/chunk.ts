// Split long text into overlapping chunks on paragraph / sentence boundaries.
// Slides are usually one chunk each; long slides, bios, memos and web pages get split.

export interface TextChunk {
  text: string;
  charStart: number;
  charEnd: number;
}

export function chunkText(text: string, maxChars = 1800, overlap = 200): TextChunk[] {
  const clean = text.replace(/\r\n/g, "\n");
  if (!clean.trim()) return [];
  if (clean.length <= maxChars) return [{ text: clean.trim(), charStart: 0, charEnd: clean.length }];

  const chunks: TextChunk[] = [];
  let start = 0;
  while (start < clean.length) {
    let end = Math.min(start + maxChars, clean.length);
    if (end < clean.length) {
      // Prefer to cut at a paragraph, then a sentence, then a space, in the back half of the window.
      const window = clean.slice(start, end);
      const min = Math.floor(maxChars / 2);
      const cut = [window.lastIndexOf("\n\n"), window.lastIndexOf(". "), window.lastIndexOf("\n"), window.lastIndexOf(" ")].find(
        (i) => i >= min,
      );
      if (cut !== undefined) end = start + cut + 1;
    }
    const piece = clean.slice(start, end).trim();
    if (piece) chunks.push({ text: piece, charStart: start, charEnd: end });
    if (end >= clean.length) break;
    start = Math.max(end - overlap, start + 1);
  }
  return chunks;
}
