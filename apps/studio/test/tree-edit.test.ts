import { createCopen, encodeCopen, type CopenFile } from "@opening-studio/copen-format";
import { assertLegal, tryMove } from "@opening-studio/copen-format/chess";
import { expect, it } from "vitest";
import { addMove, deleteSubtree, isMainline, promoteToMainline, reorderSibling } from "../src/lib/tree-edit";
import { exportPgn } from "../src/lib/pgn";

function build(...lines: string[]): { file: CopenFile; at: (line: string) => string } {
  let file = createCopen();
  const ids = new Map<string, string>();
  for (const line of lines) {
    let id = "root";
    const played: string[] = [];
    for (const san of line.split(" ")) {
      ({ file, id } = addMove(file, id, tryMove(file.tree.nodes[id]!.fen, san)!));
      played.push(san);
      ids.set(played.join(" "), id);
    }
  }
  return { file, at: (line) => ids.get(line)! };
}
const moves = (file: CopenFile) => exportPgn(file).split("\n\n")[1]!.trim();

it("adds sidelines and follows moves that already exist", () => {
  const { file } = build("e4 e5 Nf3", "e4 c5", "e4 e5 Nf3");
  expect(moves(file)).toBe("1. e4 e5 (1... c5) 2. Nf3 *");
  assertLegal(file);
});

it("accepts bad but legal moves and refuses illegal ones", () => {
  const { file, at } = build("f3 e5 g4 Qh4#");
  expect(file.tree.nodes[at("f3 e5 g4 Qh4#")]!.san).toBe("Qh4#");
  expect(tryMove(file.tree.nodes[at("f3 e5 g4 Qh4#")]!.fen, "a3")).toBeNull();
  expect(tryMove(createCopen().tree.nodes.root!.fen, { from: "e2", to: "e5" })).toBeNull();
});

it("promotes a nested line at every branch above it", () => {
  const { file, at } = build("e4 e5 Nf3 Nc6", "e4 c5 Nf3 d6", "e4 c5 Nf3 e6", "d4");
  const target = at("e4 c5 Nf3 e6");
  expect(isMainline(file, target)).toBe(false);
  const promoted = promoteToMainline(file, target);
  expect(moves(promoted)).toBe("1. e4 (1. d4) 1... c5 (1... e5 2. Nf3 Nc6) 2. Nf3 e6 (2... d6) *");
  expect(isMainline(promoted, target)).toBe(true);
  encodeCopen(promoted);
});

it("reorders siblings and stops at the ends", () => {
  const { file, at } = build("e4", "d4", "c4");
  expect(moves(reorderSibling(file, at("c4"), -1))).toBe("1. e4 (1. c4) (1. d4) *");
  expect(reorderSibling(file, at("c4"), 1)).toBe(file);
  expect(reorderSibling(file, "root", 1)).toBe(file);
});

it("deletes a subtree without touching the original", () => {
  const { file, at } = build("e4 e5 Nf3", "e4 c5 Nf3");
  const before = moves(file);
  const cut = deleteSubtree(file, at("e4 c5"));
  expect(moves(cut)).toBe("1. e4 e5 2. Nf3 *");
  expect(Object.keys(cut.tree.nodes)).toHaveLength(4);
  expect(moves(file)).toBe(before);
  encodeCopen(cut);
});
