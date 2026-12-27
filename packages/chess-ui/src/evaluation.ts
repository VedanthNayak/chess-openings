export interface Score {
  eval: number | null;
  mate: number | null;
}

/** Expected score for White from 0 to 100, on the usual logistic curve. */
export function winPercent({ eval: cp, mate }: Score): number {
  if (mate !== null) return mate >= 0 ? 100 : 0;
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * (cp ?? 0))) - 1);
}

export interface EvalView {
  /** White's share of the bar, 0-100. */
  white: number;
  text: string;
  known: boolean;
}

/** What the evaluation bar shows for a node. Checkmate is read from the move itself. */
export function evalView(node: Score & { san: string; fen: string }): EvalView {
  if (node.san.endsWith("#")) {
    const whiteWon = node.fen.split(" ")[1] === "b";
    return { white: whiteWon ? 100 : 0, text: whiteWon ? "1-0" : "0-1", known: true };
  }
  if (node.mate !== null) {
    return { white: node.mate > 0 ? 100 : 0, text: `M${Math.abs(node.mate)}`, known: true };
  }
  if (node.eval === null) return { white: 50, text: "", known: false };
  const pawns = Math.abs(node.eval) / 100;
  return {
    white: Math.min(96, Math.max(4, winPercent(node))),
    text: pawns >= 10 ? pawns.toFixed(0) : pawns.toFixed(1),
    known: true,
  };
}
