import { encodeCopen, type CopenFile } from "@opening-studio/copen-format";
import { assertLegal } from "@opening-studio/copen-format/chess";
import { expect, it } from "vitest";
import { exportPgn, importPgn } from "../src/lib/pgn";

const moves = (file: CopenFile) => exportPgn(file).split("\n\n").slice(1).join("\n\n").trim();
const find = (file: CopenFile, san: string) => Object.values(file.tree.nodes).find((n) => n.san === san)!;

it("reads variations, comments, glyphs, arrows and evals", () => {
  const [file] = importPgn(`[Event "My \\"Najdorf\\""]
[Opening "Sicilian Defense"]
[Orientation "black"]

{ Intro } 1.e4 c5 2. Nf3! d6 (2... Nc6 3. Bb5?! (3. d4 e6) 3... g6) (2...e6) 3. d4 cxd4 { [%csl Gd4,Re5][%cal Gf3d4] Take. [%eval 0.31] }
4. Nxd4 Nf6 $1 ; a line comment
5. Nc3 a6 *`);
  expect(file!.meta).toMatchObject({ title: 'My "Najdorf"', opening: "Sicilian Defense", side: "b" });
  expect(file!.tree.nodes.root!.noteMd).toBe("Intro");
  expect(find(file!, "cxd4")).toMatchObject({
    noteMd: "Take.",
    eval: 31,
    arrows: [{ from: "f3", to: "d4" }],
    highlights: [{ square: "d4" }, { square: "e5" }],
  });
  expect(find(file!, "Nf6")).toMatchObject({ badge: "great", badgeManual: true, noteMd: "a line comment" });
  expect(find(file!, "Bb5")).toMatchObject({ badge: "inaccuracy" });
  assertLegal(file!);
  encodeCopen(file!);
});

it("round-trips everything it exports", () => {
  const [first] = importPgn(
    `1. e4 { [%tags Trap|Initiative] **Bold**\n\nSecond paragraph } e5 (1... c5 2. Nf3 (2. c3 d5) 2... d6 $4) 2. Nf3 $3 { [%eval #-4] } *`,
  );
  const [second] = importPgn(exportPgn(first!));
  expect(moves(second!)).toBe(moves(first!));
  expect(find(second!, "e4")).toMatchObject({ tags: ["Trap", "Initiative"], noteMd: "**Bold**\n\nSecond paragraph" });
  expect(find(second!, "d6").badge).toBe("blunder");
});

it("keeps notes with braces from breaking the file", () => {
  const [file] = importPgn("1. e4 *");
  find(file!, "e4").noteMd = "set {a, b}";
  expect(find(importPgn(exportPgn(file!))[0]!, "e4").noteMd).toBe("set (a, b)");
});

it("handles castling with zeros, promotions and a custom start", () => {
  const [file] = importPgn(`[FEN "4k3/P7/8/8/8/8/8/4K2R w K - 0 1"]\n\n1. 0-0 Ke7 2. a8=Q *`);
  expect(moves(file!)).toBe("1. O-O Ke7 2. a8=Q *");
  expect(exportPgn(file!)).toContain('[SetUp "1"]');
  expect(moves(importPgn(exportPgn(file!))[0]!)).toBe("1. O-O Ke7 2. a8=Q *");
});

it("merges games that share a starting position", () => {
  const studies = importPgn(`[Event "A"]\n\n1. e4 e5 2. Nf3 1-0\n\n[Event "B"]\n\n1. e4 c5 0-1\n\n[Event "C"]\n[FEN "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1"]\n\n1. e4 1/2-1/2`);
  expect(studies.map(moves)).toEqual(["1. e4 e5 (1... c5) 2. Nf3 *", "1. e4 *"]);
});

it("refuses illegal moves, broken brackets and non-PGN text", () => {
  expect(() => importPgn("1. e4 e5 2. Ke3 *")).toThrow(/2\. Ke3 is not a legal move/);
  expect(() => importPgn("1. e4 Nf4 *")).toThrow(/1\.\.\. Nf4 is not a legal move/);
  expect(() => importPgn("1. e4 (1. d4 *")).toThrow();
  expect(() => importPgn("1. e4 ) *")).toThrow();
  expect(() => importPgn("")).toThrow(/no games/);
  expect(() => importPgn("<html>")).toThrow();
});
