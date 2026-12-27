import { positionKey } from "@opening-studio/copen-format/chess";

/** 32-bit FNV-1a with a final mix, over board, side to move and castling rights. */
export function hashPosition(fen: string): number {
  let h = 0x811c9dc5;
  for (const ch of positionKey(fen)) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193);
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  return h >>> 0;
}
