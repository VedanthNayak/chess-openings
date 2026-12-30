import {
  ARROW_WIDTH,
  BADGE_IMAGES,
  BOARD_THEMES,
  LAST_MOVE_COLOR,
  PIECE_IMAGES,
  arrowShape,
  matchPieces,
  squareToXY,
  xyToSquare,
  type BoardThemeId,
  type EvalView,
  type PlacedPiece,
} from "@opening-studio/chess-ui";
import type { Arrow, Badge, Highlight, Side } from "@opening-studio/copen-format";

export const REEL_WIDTH = 1080;
export const REEL_HEIGHT = 1920;

/** Everything a viewer sees. Kept inside the area Instagram does not cover with its own buttons. */
export interface ReelScene {
  title: string;
  subtitle: string;
  fen: string;
  orientation: Side;
  theme: BoardThemeId;
  coordinates: boolean;
  lastMove: { from: string; to: string } | null;
  checkSquare: string | null;
  badge: Badge | null;
  arrows: readonly Arrow[];
  highlights: readonly Highlight[];
  evaluation: EvalView;
  moveLabel: string;
  tags: readonly string[];
  note: string;
}

const SQUARE = 121;
const BOARD = { x: 84, y: 412, size: SQUARE * 8 };
const BAR = { x: 34, width: 36 };
const LEFT = BAR.x;
const RIGHT = BOARD.x + BOARD.size;
const BADGE = 52;
const GLIDE_MS = 200;
const FONT = '"Figtree Variable", system-ui, sans-serif';

const loadImage = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = src;
  });

/** Drawn once at the size it is used, because scaling an SVG on every frame is slow. */
function raster(image: HTMLImageElement, size: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  canvas.getContext("2d")!.drawImage(image, 0, 0, size, size);
  return canvas;
}

export type ReelImages = Map<string, HTMLCanvasElement>;
let assets: Promise<ReelImages> | null = null;
/** Loads piece and badge pictures and the font, so the first recorded frame is complete. */
export function loadReelAssets() {
  assets ??= (async () => {
    const sources = Object.entries({ ...PIECE_IMAGES, ...BADGE_IMAGES });
    const images = await Promise.all(sources.map(async ([key, src]) => [key, raster(await loadImage(src), key in PIECE_IMAGES ? SQUARE : BADGE)] as const));
    await Promise.all(["500", "600", "700"].map((weight) => document.fonts.load(`${weight} 40px ${FONT}`)));
    return new Map(images);
  })();
  return assets;
}

/** Breaks text into at most `maxLines` lines, ending the last with an ellipsis when there is more. */
export function wrapText(measure: (text: string) => number, text: string, width: number, maxLines: number): string[] {
  const lines: string[] = [];
  let truncated = false;
  outer: for (const paragraph of text.split("\n")) {
    let line = "";
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const longer = line ? `${line} ${word}` : word;
      if (!line || measure(longer) <= width) line = longer;
      else {
        lines.push(line);
        line = word;
        if (lines.length === maxLines) {
          truncated = true;
          break outer;
        }
      }
    }
    if (!line) continue;
    if (lines.length === maxLines) {
      truncated = true;
      break;
    }
    lines.push(line);
  }
  const fit = (line: string, suffix: string) => {
    while (line.length > 1 && measure(line + suffix) > width) line = line.slice(0, -1);
    return line.replace(/[\s,.;:]+$/, "") + suffix;
  };
  return lines.map((line, i) => {
    if (truncated && i === lines.length - 1) return fit(line, "…");
    return measure(line) > width ? fit(line, "…") : line;
  });
}

export class ReelComposer {
  private ctx: CanvasRenderingContext2D;
  private readonly screen: CanvasRenderingContext2D;
  /** Everything that only changes from move to move: text, squares, highlights. */
  private readonly backdrop: CanvasRenderingContext2D;
  private scene: ReelScene | null = null;
  private pieces: PlacedPiece[] = [];
  private from = new Map<number, [number, number]>();
  private movedAt = 0;
  private bar = 50;
  private drawnAt = 0;

  constructor(
    canvas: HTMLCanvasElement,
    private readonly images: ReelImages,
  ) {
    canvas.width = REEL_WIDTH;
    canvas.height = REEL_HEIGHT;
    this.ctx = this.screen = canvas.getContext("2d", { alpha: false })!;
    const layer = document.createElement("canvas");
    layer.width = REEL_WIDTH;
    layer.height = REEL_HEIGHT;
    this.backdrop = layer.getContext("2d", { alpha: false })!;
  }

  setScene(scene: ReelScene, now: number): void {
    const previous = this.scene;
    this.scene = scene;
    this.paintBackdrop(scene);
    if (previous?.fen === scene.fen && previous.orientation === scene.orientation) return;
    const still = !previous || previous.orientation !== scene.orientation;
    const shown = new Map(this.pieces.map((p) => [p.key, this.positionOf(p, now, previous?.orientation ?? "w")]));
    this.pieces = matchPieces(this.pieces, scene.fen);
    this.from = still ? new Map() : shown;
    this.movedAt = now;
    if (!previous) this.bar = scene.evaluation.white;
  }

  /** Square under a point given in canvas pixels. */
  squareAt(x: number, y: number): string | null {
    return xyToSquare((x - BOARD.x) / SQUARE, (y - BOARD.y) / SQUARE, this.scene?.orientation ?? "w");
  }

  private positionOf(piece: PlacedPiece, now: number, orientation: Side): [number, number] {
    const to = squareToXY(piece.square, orientation);
    const from = this.from.get(piece.key);
    if (!from) return to;
    const t = Math.min(1, (now - this.movedAt) / GLIDE_MS);
    const eased = 1 - (1 - t) ** 3;
    return [from[0] + (to[0] - from[0]) * eased, from[1] + (to[1] - from[1]) * eased];
  }

  draw(now: number): void {
    const { scene } = this;
    if (!scene) return;
    this.screen.drawImage(this.backdrop.canvas, 0, 0);
    // Eased by time, so the bar moves at the same speed at any frame rate.
    const elapsed = Math.min(100, Math.max(0, now - this.drawnAt));
    this.drawnAt = now;
    this.bar += (scene.evaluation.white - this.bar) * (1 - Math.exp(-elapsed / 190));
    this.drawBar(scene);
    this.drawPieces(scene, now);
  }

  private paintBackdrop(scene: ReelScene): void {
    this.ctx = this.backdrop;
    this.ctx.fillStyle = "#262421";
    this.ctx.fillRect(0, 0, REEL_WIDTH, REEL_HEIGHT);
    this.drawHeader(scene);
    this.drawSquares(scene);
    this.drawCaption(scene);
    this.ctx = this.screen;
  }

  private font(weight: number, size: number): void {
    this.ctx.font = `${weight} ${size}px ${FONT}`;
  }

  private drawHeader(scene: ReelScene): void {
    const { ctx } = this;
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    let y = BOARD.y - 34;
    if (scene.subtitle) {
      this.font(500, 38);
      ctx.fillStyle = "#a9a69f";
      ctx.fillText(this.wrap(scene.subtitle, RIGHT - LEFT, 1)[0] ?? "", LEFT, y);
      y -= 56;
    }
    // Long titles take two smaller lines, which keeps both below Instagram's top bar.
    this.font(700, 64);
    const small = ctx.measureText(scene.title).width > RIGHT - LEFT;
    if (small) this.font(700, 50);
    ctx.fillStyle = "#f3f2ee";
    const lines = this.wrap(scene.title, RIGHT - LEFT, small ? 2 : 1);
    lines.forEach((line, i) => ctx.fillText(line, LEFT, y - (lines.length - 1 - i) * 56));
  }

  private wrap(text: string, width: number, maxLines: number): string[] {
    return wrapText((t) => this.ctx.measureText(t).width, text, width, maxLines);
  }

  private drawBar({ evaluation, orientation }: ReelScene): void {
    const { ctx } = this;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(BAR.x, BOARD.y, BAR.width, BOARD.size, 6);
    ctx.clip();
    ctx.fillStyle = "#403d39";
    ctx.fillRect(BAR.x, BOARD.y, BAR.width, BOARD.size);
    const height = (BOARD.size * this.bar) / 100;
    ctx.fillStyle = "#f3f2ee";
    ctx.fillRect(BAR.x, orientation === "w" ? BOARD.y + BOARD.size - height : BOARD.y, BAR.width, height);
    ctx.restore();
    if (!evaluation.known) return;
    const whiteAhead = evaluation.white >= 50;
    const bottom = whiteAhead === (orientation === "w");
    this.font(700, 19);
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = whiteAhead ? "#302e2b" : "#f3f2ee";
    ctx.fillText(evaluation.text, BAR.x + BAR.width / 2, bottom ? BOARD.y + BOARD.size - 12 : BOARD.y + 25);
  }

  private drawSquares(scene: ReelScene): void {
    const { ctx } = this;
    const { orientation } = scene;
    const theme = BOARD_THEMES[scene.theme];
    ctx.save();
    ctx.translate(BOARD.x, BOARD.y);

    const fill = (square: string, color: string, alpha = 1) => {
      const [x, y] = squareToXY(square, orientation);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      ctx.fillRect(x * SQUARE, y * SQUARE, SQUARE, SQUARE);
      ctx.globalAlpha = 1;
    };
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        ctx.fillStyle = (x + y) % 2 ? theme.dark : theme.light;
        ctx.fillRect(x * SQUARE, y * SQUARE, SQUARE, SQUARE);
      }
    }
    if (scene.lastMove) {
      fill(scene.lastMove.from, LAST_MOVE_COLOR);
      fill(scene.lastMove.to, LAST_MOVE_COLOR);
    }
    for (const h of scene.highlights) fill(h.square, h.color, 0.72);
    if (scene.checkSquare) {
      const [x, y] = squareToXY(scene.checkSquare, orientation).map((v) => (v + 0.5) * SQUARE) as [number, number];
      const glow = ctx.createRadialGradient(x, y, 0, x, y, SQUARE * 0.7);
      glow.addColorStop(0, "rgba(225,45,30,0.8)");
      glow.addColorStop(1, "rgba(225,45,30,0)");
      ctx.fillStyle = glow;
      ctx.fillRect(x - SQUARE / 2, y - SQUARE / 2, SQUARE, SQUARE);
    }

    if (scene.coordinates) {
      this.font(700, 25);
      for (let i = 0; i < 8; i++) {
        const square = xyToSquare(i, i, orientation)!;
        ctx.textAlign = "left";
        ctx.textBaseline = "top";
        ctx.fillStyle = i % 2 ? theme.light : theme.dark;
        ctx.fillText(square[1]!, 6, i * SQUARE + 7);
        ctx.textAlign = "right";
        ctx.textBaseline = "alphabetic";
        ctx.fillStyle = i % 2 ? theme.dark : theme.light;
        ctx.fillText(square[0]!, (i + 1) * SQUARE - 6, BOARD.size - 8);
      }
    }

    ctx.restore();
  }

  private drawPieces(scene: ReelScene, now: number): void {
    const { ctx, images } = this;
    const { orientation } = scene;
    ctx.save();
    ctx.translate(BOARD.x, BOARD.y);
    // Pieces on the move are drawn last, so they pass over the others.
    const moving = (p: PlacedPiece) => Number(this.from.has(p.key) && scene.lastMove?.to === p.square);
    for (const piece of [...this.pieces].sort((a, b) => moving(a) - moving(b))) {
      const [x, y] = this.positionOf(piece, now, orientation);
      ctx.drawImage(images.get(piece.code)!, x * SQUARE, y * SQUARE);
    }

    ctx.save();
    ctx.scale(SQUARE, SQUARE);
    ctx.globalAlpha = 0.82;
    ctx.lineWidth = ARROW_WIDTH;
    for (const arrow of scene.arrows) {
      const { shaft, head } = arrowShape(arrow.from, arrow.to, orientation);
      ctx.strokeStyle = ctx.fillStyle = arrow.color;
      ctx.stroke(new Path2D(shaft));
      ctx.fill(new Path2D(head));
    }
    ctx.restore();

    if (scene.badge && scene.lastMove) {
      const [x, y] = squareToXY(scene.lastMove.to, orientation);
      const size = BADGE;
      // Kept on the canvas at the right edge and clear of the header at the top.
      const bx = Math.min((x + 1) * SQUARE - size * 0.62, BOARD.size - size * 0.8);
      ctx.drawImage(images.get(scene.badge)!, bx, y * SQUARE - size * 0.35);
    }
    ctx.restore();
  }

  private drawCaption(scene: ReelScene): void {
    const { ctx } = this;
    const top = BOARD.y + BOARD.size + 30;
    let x = LEFT;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    if (scene.moveLabel) {
      this.font(700, 44);
      ctx.fillStyle = "#f3f2ee";
      ctx.fillText(scene.moveLabel, x, top + 29);
      x += ctx.measureText(scene.moveLabel).width + 26;
    }
    this.font(600, 29);
    for (const tag of scene.tags) {
      const width = ctx.measureText(tag).width + 40;
      if (x + width > RIGHT) break;
      ctx.beginPath();
      ctx.roundRect(x, top, width, 56, 28);
      ctx.fillStyle = "#453d2b";
      ctx.fill();
      ctx.fillStyle = "#f0cd7c";
      ctx.fillText(tag, x + 20, top + 30);
      x += width + 12;
    }
    if (!scene.note) return;
    const hasRow = scene.moveLabel || scene.tags.length;
    this.font(500, 38);
    ctx.fillStyle = "#e2dfd8";
    ctx.textBaseline = "alphabetic";
    const first = hasRow ? top + 108 : top + 40;
    this.wrap(scene.note, RIGHT - LEFT, 3).forEach((line, i) => ctx.fillText(line, LEFT, first + i * 48));
  }
}
