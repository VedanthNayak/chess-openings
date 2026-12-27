import { START_FEN } from "@opening-studio/copen-format";
import { tryMove } from "@opening-studio/copen-format/chess";
import { describe, expect, it } from "vitest";
import { isBook } from "../src/engine/book";
import { classifyMove, isSacrifice, type Analysis } from "../src/engine/classify";
import { parseInfo } from "../src/engine/uci";

const cp = (value: number) => ({ eval: value, mate: null });
const mate = (value: number) => ({ eval: null, mate: value });
const analysis = (best: number, bestMove: string, second: number | null = best - 5): Analysis => ({
  score: cp(best),
  depth: 16,
  bestMove,
  second: second === null ? null : cp(second),
});
const judge = (uci: string, before: Analysis, after: ReturnType<typeof cp | typeof mate>, fen = START_FEN) =>
  classifyMove({ fenBefore: fen, fenAfter: fen, uci, before, after, previousTo: null });

describe("parseInfo", () => {
  it("reads scores from White's side and keeps only the first move", () => {
    const line = "info depth 12 seldepth 20 multipv 2 score cp 34 nodes 9 nps 9 time 5 pv e2e4 e7e5 g1f3";
    expect(parseInfo(line, true)).toEqual({ depth: 12, rank: 2, score: cp(34), firstMove: "e2e4" });
    expect(parseInfo(line, false)!.score).toEqual(cp(-34));
    expect(parseInfo("info depth 5 score mate -2 pv a7a6", false)!.score).toEqual(mate(2));
    expect(parseInfo("info depth 9 score cp 10 lowerbound nodes 1 pv e2e4", true)).toBeNull();
    expect(parseInfo("info string hello", true)).toBeNull();
  });
});

describe("classifyMove", () => {
  it("grades by winning chance lost", () => {
    const before = analysis(30, "e2e4");
    expect(judge("e2e4", before, cp(28))).toBe("best");
    expect(judge("d2d4", before, cp(10))).toBe("good");
    expect(judge("b1a3", before, cp(-50))).toBe("inaccuracy");
    expect(judge("f2f3", before, cp(-130))).toBe("mistake");
    expect(judge("g2g4", before, cp(-400))).toBe("blunder");
  });

  it("grades Black from Black's side", () => {
    const fen = tryMove(START_FEN, "e4")!.fen;
    const before: Analysis = { score: cp(30), depth: 16, bestMove: "e7e5", second: cp(35) };
    expect(judge("e7e5", before, cp(25), fen)).toBe("best");
    expect(judge("g7g5", before, cp(400), fen)).toBe("blunder");
  });

  it("calls the only good move great, unless it is a recapture", () => {
    const before = analysis(40, "e2e4", -200);
    expect(judge("e2e4", before, cp(40))).toBe("great");
    expect(
      classifyMove({ fenBefore: START_FEN, fenAfter: START_FEN, uci: "e2e4", before, after: cp(40), previousTo: "e4" }),
    ).toBe("best");
  });

  it("calls missing a mate-in-one that still wins good, and walking into mate a blunder", () => {
    const winning: Analysis = { score: mate(1), depth: 16, bestMove: "a1a8", second: cp(900) };
    expect(judge("a2a3", winning, cp(900))).toBe("good");
    expect(judge("g2g4", analysis(0, "e2e4"), mate(-2))).toBe("blunder");
  });

  it("spots sacrifices", () => {
    // Legal's mate: 5. Nxe5 leaves the queen on d1 to the bishop on g4.
    const legal = "rn1qkbnr/ppp2p1p/3p2p1/4p3/2B1P1b1/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 0 5";
    expect(isSacrifice(legal, "f3e5")).toBe(true);
    expect(isSacrifice(legal, "h2h3")).toBe(false);
    expect(isSacrifice(START_FEN, "e2e4")).toBe(false);
    expect(judge("f3e5", analysis(300, "f3e5", 40), cp(300), legal)).toBe("brilliant");
  });
});

it("knows named openings and not nonsense", () => {
  const play = (...sans: string[]) => sans.reduce((fen, san) => tryMove(fen, san)!.fen, START_FEN);
  expect(isBook(play("e4", "c5", "Nf3", "d6", "d4", "cxd4", "Nxd4", "Nf6", "Nc3", "a6"))).toBe(true);
  expect(isBook(play("a4", "h5", "Ra3", "Rh6"))).toBe(false);
});
