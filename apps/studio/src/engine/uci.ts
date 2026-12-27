import type { Score } from "@opening-studio/chess-ui";

export interface EngineInfo {
  depth: number;
  rank: number;
  /** From White's side, whoever is to move. */
  score: Score;
  firstMove: string;
}

/**
 * Reads one `info` line. The engine also sends its full line here; only the first move is taken,
 * to compare with the move played, and the rest is dropped on the spot.
 */
export function parseInfo(line: string, whiteToMove: boolean): EngineInfo | null {
  const m = /^info .*?\bdepth (\d+) .*?\bscore (cp|mate) (-?\d+)( (?:upper|lower)bound)?.* pv (\S+)/.exec(line);
  if (!m || m[4]) return null;
  const value = Number(m[3]) * (whiteToMove ? 1 : -1) || 0;
  return {
    depth: Number(m[1]),
    rank: Number(/\bmultipv (\d+)/.exec(line)?.[1] ?? 1),
    score: m[2] === "cp" ? { eval: value, mate: null } : { eval: null, mate: value },
    firstMove: m[5]!,
  };
}
