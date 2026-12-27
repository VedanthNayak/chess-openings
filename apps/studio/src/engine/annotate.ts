import type { Score } from "@opening-studio/chess-ui";
import type { CopenFile, CopenNode } from "@opening-studio/copen-format";
import { positionStatus, tryMove } from "@opening-studio/copen-format/chess";
import { isBook } from "./book";
import { classifyMove } from "./classify";
import type { Engine } from "./engine";

export type EngineFacts = Pick<CopenNode, "eval" | "mate"> & Partial<Pick<CopenNode, "badge">>;

const hasScore = (node: CopenNode) => node.eval !== null || node.mate !== null;

export function needsEngine(file: CopenFile, id: string): boolean {
  const node = file.tree.nodes[id];
  return !!node && (!hasScore(node) || (node.parentId !== null && node.badge === null && !node.badgeManual));
}

/**
 * Works out what is missing on a node: its score, and its badge unless one was chosen by hand.
 * Scores that are already in the file are kept. Returns null when cancelled.
 */
export async function annotateNode(
  engine: Engine,
  file: CopenFile,
  id: string,
  onProgress?: (score: Score, depth: number) => void,
): Promise<EngineFacts | null> {
  const node = file.tree.nodes[id]!;
  const { terminal } = positionStatus(node.fen);

  let score: Score;
  if (terminal === "checkmate") score = { eval: null, mate: 0 };
  else if (terminal === "draw") score = { eval: 0, mate: null };
  else if (hasScore(node)) score = { eval: node.eval, mate: node.mate };
  else {
    const analysis = await engine.analyse(node.fen, onProgress);
    if (!analysis) return null;
    score = analysis.score;
  }

  const parent = node.parentId ? file.tree.nodes[node.parentId] : undefined;
  if (!parent || node.badgeManual || node.badge) return score;
  if (terminal === "checkmate") return { ...score, badge: "best" };
  if (isBook(node.fen)) return { ...score, badge: "book" };

  const before = await engine.analyse(parent.fen);
  if (!before) return null;
  const grand = parent.parentId ? file.tree.nodes[parent.parentId] : undefined;
  return {
    ...score,
    badge: classifyMove({
      fenBefore: parent.fen,
      fenAfter: node.fen,
      uci: tryMove(parent.fen, node.san)!.uci,
      before,
      after: score,
      previousTo: grand ? tryMove(grand.fen, parent.san)!.to : null,
    }),
  };
}
