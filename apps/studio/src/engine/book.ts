import { BOOK_DATA } from "./book-data";
import { hashPosition } from "./book-hash";

let positions: Set<number> | null = null;

function load(): Set<number> {
  const bytes = Uint8Array.from(atob(BOOK_DATA), (c) => c.charCodeAt(0));
  return new Set(new Uint32Array(bytes.buffer));
}

/** Whether a position lies on a named opening line. */
export function isBook(fen: string): boolean {
  positions ??= load();
  return positions.has(hashPosition(fen));
}
