import { winPercent, type Score } from "@opening-studio/chess-ui";
import type { Badge } from "@opening-studio/copen-format";
import { Chess } from "chess.js";

/** What the engine reports about a position. No move lines: only the first move is ever kept, and only in memory. */
export interface Analysis {
  score: Score;
  depth: number;
  bestMove: string | null;
  /** Score of the second-best move, when there is one. */
  second: Score | null;
}

export interface MoveContext {
  fenBefore: string;
  fenAfter: string;
  uci: string;
  before: Analysis;
  after: Score;
  /** Square of the opponent's previous move, to tell a recapture from a find. */
  previousTo: string | null;
}

const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

/** Most material the side to move can win by captures on one square, each side using its cheapest piece. */
function exchangeGain(chess: Chess, square: string): number {
  const captures = chess.moves({ verbose: true }).filter((m) => m.to === square && m.captured);
  if (!captures.length) return 0;
  const cheapest = captures.reduce((a, b) => (VALUE[b.piece]! < VALUE[a.piece]! ? b : a));
  chess.move(cheapest);
  const gain = VALUE[cheapest.captured!]! - exchangeGain(chess, square);
  chess.undo();
  return Math.max(0, gain);
}

/** Whether the move leaves at least a minor piece's worth of material for the taking. */
export function isSacrifice(fenBefore: string, uci: string): boolean {
  const chess = new Chess(fenBefore);
  const mover = chess.turn();
  const move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  const won = move.captured ? VALUE[move.captured]! : 0;
  return chess
    .board()
    .flat()
    .some((p) => p && p.color === mover && !"pk".includes(p.type) && exchangeGain(chess, p.square) - won >= 2);
}

/** Judges a move by how much winning chance it gave up. Never used to restrict what can be played. */
export function classifyMove(ctx: MoveContext): Badge {
  const white = ctx.fenBefore.split(" ")[1] === "w";
  const chance = (score: Score) => (white ? winPercent(score) : 100 - winPercent(score));
  const best = chance(ctx.before.score);
  const played = chance(ctx.after);
  const loss = Math.max(0, best - played);
  const isBest = ctx.uci === ctx.before.bestMove || loss < 0.5;
  const hadChoice = ctx.before.second !== null;

  if (hadChoice && (isBest || loss < 2) && played >= 45 && best < 95 && isSacrifice(ctx.fenBefore, ctx.uci)) {
    return "brilliant";
  }
  if (isBest) {
    const recapture = ctx.previousTo === ctx.uci.slice(2, 4);
    const onlyMove = ctx.uci === ctx.before.bestMove && hadChoice && best - chance(ctx.before.second!) >= 10;
    return onlyMove && !recapture && played >= 40 ? "great" : "best";
  }
  if (loss <= 5) return "good";
  if (loss <= 10) return "inaccuracy";
  if (loss <= 20) return "mistake";
  return "blunder";
}
