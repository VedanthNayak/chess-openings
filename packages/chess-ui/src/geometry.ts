import type { Side } from "@opening-studio/copen-format";

export interface PlacedPiece {
  key: number;
  code: string;
  square: string;
}

const FILES = "abcdefgh";

/** Column and row of a square as seen from `orientation`, from the top left. */
export function squareToXY(square: string, orientation: Side): [number, number] {
  const file = FILES.indexOf(square[0]!);
  const rank = Number(square[1]) - 1;
  return orientation === "w" ? [file, 7 - rank] : [7 - file, rank];
}

export function xyToSquare(x: number, y: number, orientation: Side): string | null {
  const col = Math.floor(x);
  const row = Math.floor(y);
  if (col < 0 || col > 7 || row < 0 || row > 7) return null;
  return orientation === "w" ? `${FILES[col]}${8 - row}` : `${FILES[7 - col]}${row + 1}`;
}

export function parsePlacement(fen: string): Map<string, string> {
  const pieces = new Map<string, string>();
  fen
    .split(" ")[0]!
    .split("/")
    .forEach((row, r) => {
      let file = 0;
      for (const ch of row) {
        if (/\d/.test(ch)) file += Number(ch);
        else pieces.set(`${FILES[file++]}${8 - r}`, (ch === ch.toUpperCase() ? "w" : "b") + ch.toUpperCase());
      }
    });
  return pieces;
}

let nextKey = 1;

/**
 * Carries piece identity from one position to the next, so each piece glides from where it was.
 * A piece that did not move keeps its key; the rest pair with the nearest unclaimed twin.
 */
export function matchPieces(previous: readonly PlacedPiece[], fen: string): PlacedPiece[] {
  const target = parsePlacement(fen);
  const result: PlacedPiece[] = [];
  const spare: PlacedPiece[] = [];
  for (const piece of previous) {
    if (target.get(piece.square) === piece.code) {
      result.push(piece);
      target.delete(piece.square);
    } else spare.push(piece);
  }
  for (const [square, code] of target) {
    let best = -1;
    let bestDistance = Infinity;
    spare.forEach((piece, i) => {
      if (piece.code !== code) return;
      const [ax, ay] = squareToXY(piece.square, "w");
      const [bx, by] = squareToXY(square, "w");
      const distance = (ax - bx) ** 2 + (ay - by) ** 2;
      if (distance < bestDistance) [best, bestDistance] = [i, distance];
    });
    const twin = best >= 0 ? spare.splice(best, 1)[0] : undefined;
    result.push({ key: twin?.key ?? nextKey++, code, square });
  }
  // Stable order, so the DOM never re-inserts a piece that is mid-transition.
  return result.sort((a, b) => a.key - b.key);
}

export const ARROW_WIDTH = 0.2;

/** Shaft and head of an arrow in board units (0-8). Knight moves bend, as players expect. */
export function arrowShape(from: string, to: string, orientation: Side): { shaft: string; head: string } {
  const [fx, fy] = squareToXY(from, orientation).map((v) => v + 0.5) as [number, number];
  const [tx, ty] = squareToXY(to, orientation).map((v) => v + 0.5) as [number, number];
  const dx = tx - fx;
  const dy = ty - fy;
  const knight = Math.abs(dx * dy) === 2;
  const corner: [number, number] = Math.abs(dx) > Math.abs(dy) ? [tx, fy] : [fx, ty];
  const [sx, sy] = knight ? corner : [fx, fy];
  const legLength = Math.hypot(tx - sx, ty - sy);
  const ux = (tx - sx) / legLength;
  const uy = (ty - sy) / legLength;
  const headLength = 0.42;
  const headHalf = 0.28;
  const baseX = tx - ux * headLength;
  const baseY = ty - uy * headLength;

  const startX = knight ? corner[0] - fx : dx;
  const startY = knight ? corner[1] - fy : dy;
  const startLength = Math.hypot(startX, startY);
  const ox = fx + (startX / startLength) * 0.34;
  const oy = fy + (startY / startLength) * 0.34;

  const p = (x: number, y: number) => `${x.toFixed(3)} ${y.toFixed(3)}`;
  return {
    shaft: `M${p(ox, oy)}${knight ? `L${p(...corner)}` : ""}L${p(baseX, baseY)}`,
    head: `M${p(tx, ty)}L${p(baseX - uy * headHalf, baseY + ux * headHalf)}L${p(baseX + uy * headHalf, baseY - ux * headHalf)}Z`,
  };
}
