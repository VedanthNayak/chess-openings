import { Chess, type Move, type Square } from "chess.js";
import { CopenError, decodeCopen } from "./codec";
import type { CopenFile } from "./schema";

export type { Move, Square };
export type Promotion = "q" | "r" | "b" | "n";

export interface PlayedMove {
  san: string;
  fen: string;
  from: string;
  to: string;
  uci: string;
  captured: boolean;
}

const toPlayed = (move: Move): PlayedMove => ({
  san: move.san,
  fen: move.after,
  from: move.from,
  to: move.to,
  uci: move.lan,
  captured: move.isCapture() || move.isEnPassant(),
});

/** Plays a move and returns it, or null when chess rules do not allow it. */
export function tryMove(
  fen: string,
  move: string | { from: string; to: string; promotion?: Promotion },
): PlayedMove | null {
  try {
    return toPlayed(new Chess(fen).move(move));
  } catch {
    return null;
  }
}

export function legalDests(fen: string): Map<string, string[]> {
  const dests = new Map<string, string[]>();
  for (const move of new Chess(fen).moves({ verbose: true })) {
    const list = dests.get(move.from);
    if (!list) dests.set(move.from, [move.to]);
    else if (!list.includes(move.to)) list.push(move.to);
  }
  return dests;
}

export type Terminal = "checkmate" | "draw" | null;

export function positionStatus(fen: string): { checkSquare: string | null; terminal: Terminal } {
  const chess = new Chess(fen);
  const king = chess.isCheck() ? chess.findPiece({ type: "k", color: chess.turn() })[0] : undefined;
  return {
    checkSquare: king ?? null,
    terminal: chess.isCheckmate()
      ? "checkmate"
      : chess.isStalemate() || chess.isInsufficientMaterial()
        ? "draw"
        : null,
  };
}

/** Returns why a FEN cannot be used as a starting position, or null when it can. */
export function fenProblem(fen: string): string | null {
  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch (error) {
    return error instanceof Error ? error.message.replace(/^Invalid FEN: /, "") : "invalid FEN";
  }
  const waiting = chess.turn() === "w" ? "b" : "w";
  const king = chess.findPiece({ type: "k", color: waiting })[0];
  if (king && chess.isAttacked(king, chess.turn())) return "the side that is not to move is in check";
  return null;
}

/** Board, side to move and castling rights: what makes two positions the same for study purposes. */
export const positionKey = (fen: string): string => fen.split(" ", 3).join(" ");

/** Replays every move in the tree, so a hand-edited file cannot smuggle in an illegal one. */
export function assertLegal(file: CopenFile): void {
  const { nodes, rootId } = file.tree;
  const problem = fenProblem(nodes[rootId]!.fen);
  if (problem) throw new CopenError("illegal-move", `The starting position is not valid: ${problem}.`);
  for (const node of Object.values(nodes)) {
    if (node.parentId === null) continue;
    const played = tryMove(nodes[node.parentId]!.fen, node.san);
    if (!played || played.san !== node.san || positionKey(played.fen) !== positionKey(node.fen)) {
      throw new CopenError("illegal-move", `The file contains an illegal move (${node.san}).`);
    }
  }
}

/** Decodes a file and confirms every move in it is legal. Use this for any file from outside. */
export function openCopen(bytes: Uint8Array): CopenFile {
  const file = decodeCopen(bytes);
  assertLegal(file);
  return file;
}
