import type { Arrow, Badge, Highlight, Side } from "@opening-studio/copen-format";
import type { Promotion } from "@opening-studio/copen-format/chess";
import { memo, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { BADGE_IMAGES, BADGE_INFO } from "./badges";
import { ARROW_WIDTH, arrowShape, matchPieces, squareToXY, xyToSquare, type PlacedPiece } from "./geometry";
import { PIECE_IMAGES } from "./pieces";
import { BOARD_THEMES, CHECK_COLOR, LAST_MOVE_COLOR, type BoardThemeId } from "./themes";

export interface BoardProps {
  fen: string;
  orientation: Side;
  theme?: BoardThemeId;
  coordinates?: boolean;
  lastMove?: { from: string; to: string } | null;
  checkSquare?: string | null;
  badge?: Badge | null;
  arrows?: readonly Arrow[];
  highlights?: readonly Highlight[];
  scratchArrows?: readonly Arrow[];
  scratchHighlights?: readonly Highlight[];
  /** Moves the user may make. Leave out for a board that only displays. */
  dests?: ReadonlyMap<string, readonly string[]>;
  onMove?: (from: string, to: string, promotion?: Promotion) => void;
  /** A drawn arrow, or a square when `from` equals `to`. */
  onDraw?: (from: string, to: string, shift: boolean) => void;
  drawColor?: string;
  /** Draw with the main button or a finger instead of moving pieces. */
  drawMode?: boolean;
  label?: string;
}

const FILES = [..."abcdefgh"];
const RANKS = [..."87654321"];
const PROMOTIONS: Promotion[] = ["q", "n", "r", "b"];

type Gesture =
  | { kind: "drag"; from: string; x: number; y: number; moved: boolean; wasSelected: boolean }
  | { kind: "draw"; from: string; to: string | null; shift: boolean };

export function Board(props: BoardProps) {
  const { fen, orientation, dests, onMove, onDraw } = props;
  const theme = BOARD_THEMES[props.theme ?? "green"];
  const root = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [gesture, setGesture] = useState<Gesture | null>(null);
  const [promoting, setPromoting] = useState<{ from: string; to: string } | null>(null);

  const placed = useRef<{ fen: string; pieces: PlacedPiece[] }>({ fen: "", pieces: [] });
  if (placed.current.fen !== fen) placed.current = { fen, pieces: matchPieces(placed.current.pieces, fen) };
  const pieces = placed.current.pieces;

  // Turning the board should not send every piece gliding across it.
  const shownOrientation = useRef(orientation);
  const turned = shownOrientation.current !== orientation;
  useEffect(() => {
    shownOrientation.current = orientation;
  }, [orientation]);

  useEffect(() => {
    setSelected(null);
    setPromoting(null);
    setGesture(null);
  }, [fen]);

  const point = (event: { clientX: number; clientY: number }): [number, number] => {
    const box = root.current!.getBoundingClientRect();
    return [((event.clientX - box.left) / box.width) * 8, ((event.clientY - box.top) / box.height) * 8];
  };
  const squareAt = (event: { clientX: number; clientY: number }) => xyToSquare(...point(event), orientation);

  const move = (from: string, to: string) => {
    setSelected(null);
    const piece = pieces.find((p) => p.square === from);
    if (piece?.code[1] === "P" && /[18]$/.test(to)) setPromoting({ from, to });
    else onMove?.(from, to);
  };

  const onPointerDown = (event: ReactPointerEvent) => {
    const square = squareAt(event);
    if (!square || promoting) return;
    const wantsDraw = event.button === 2 || (event.button === 0 && (event.ctrlKey || props.drawMode));
    if (wantsDraw) {
      if (!onDraw) return;
      root.current!.setPointerCapture(event.pointerId);
      setGesture({ kind: "draw", from: square, to: square, shift: event.shiftKey });
      return;
    }
    if (event.button !== 0) return;
    if (selected && dests?.get(selected)?.includes(square)) {
      move(selected, square);
      return;
    }
    if (dests?.has(square)) {
      const [x, y] = point(event);
      root.current!.setPointerCapture(event.pointerId);
      setGesture({ kind: "drag", from: square, x, y, moved: false, wasSelected: selected === square });
      setSelected(square);
    } else setSelected(null);
  };

  const onPointerMove = (event: ReactPointerEvent) => {
    if (!gesture) return;
    if (gesture.kind === "draw") {
      const to = squareAt(event);
      if (to !== gesture.to) setGesture({ ...gesture, to });
      return;
    }
    const [x, y] = point(event);
    const moved = gesture.moved || Math.hypot(x - gesture.x, y - gesture.y) > 0.08;
    if (moved) setGesture({ ...gesture, x, y, moved });
  };

  const onPointerUp = (event: ReactPointerEvent) => {
    if (!gesture) return;
    const square = squareAt(event);
    setGesture(null);
    if (gesture.kind === "draw") {
      if (square) onDraw?.(gesture.from, square, gesture.shift || event.shiftKey);
    } else if (square && square !== gesture.from) {
      if (dests?.get(gesture.from)?.includes(square)) move(gesture.from, square);
      else setSelected(null);
    } else if (gesture.wasSelected) setSelected(null);
  };

  const at = (square: string) => {
    const [x, y] = squareToXY(square, orientation);
    return { transform: `translate(${x * 100}%, ${y * 100}%)` };
  };
  const occupied = new Set(pieces.map((p) => p.square));
  const drag = gesture?.kind === "drag" && gesture.moved ? gesture : null;
  const hover = drag && xyToSquare(drag.x, drag.y, orientation);
  const targets = selected && !props.drawMode ? (dests?.get(selected) ?? []) : [];

  return (
    <div
      ref={root}
      className="board"
      role="img"
      aria-label={props.label ?? "Chess board"}
      data-draw={props.drawMode || undefined}
      style={{ "--sq-light": theme.light, "--sq-dark": theme.dark } as React.CSSProperties}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => setGesture(null)}
      onContextMenu={(event) => event.preventDefault()}
    >
      {props.lastMove && (
        <>
          <i className="sq" style={{ ...at(props.lastMove.from), background: LAST_MOVE_COLOR }} />
          <i className="sq" style={{ ...at(props.lastMove.to), background: LAST_MOVE_COLOR }} />
        </>
      )}
      {[...(props.highlights ?? []), ...(props.scratchHighlights ?? [])].map((h, i) => (
        <i key={i} className="sq" style={{ ...at(h.square), background: h.color, opacity: 0.72 }} />
      ))}
      {selected && <i className="sq" style={{ ...at(selected), background: LAST_MOVE_COLOR }} />}
      {props.checkSquare && (
        <i className="sq" style={{ ...at(props.checkSquare), background: `radial-gradient(${CHECK_COLOR}, transparent 72%)` }} />
      )}
      {(props.coordinates ?? true) && <Coordinates orientation={orientation} />}
      {targets.map((square) => (
        <i key={square} className={occupied.has(square) ? "sq dest-take" : "sq dest"} style={at(square)} />
      ))}
      {hover && targets.includes(hover) && <i className="sq dest-hover" style={at(hover)} />}

      {pieces.map((piece) => {
        const dragging = drag?.from === piece.square;
        return (
          <i
            key={piece.key}
            className="piece"
            data-movable={(!props.drawMode && dests?.has(piece.square)) || undefined}
            data-dragging={dragging || undefined}
            data-still={turned || undefined}
            style={{
              backgroundImage: `url("${PIECE_IMAGES[piece.code]}")`,
              ...(dragging
                ? { transform: `translate(${(drag.x - 0.5) * 100}%, ${(drag.y - 0.5) * 100}%) scale(1.08)` }
                : at(piece.square)),
            }}
          />
        );
      })}

      <svg className="board-arrows" viewBox="0 0 8 8" aria-hidden="true">
        {props.arrows?.map((a, i) => <ArrowMark key={i} arrow={a} orientation={orientation} />)}
        {props.scratchArrows?.map((a, i) => <ArrowMark key={`s${i}`} arrow={a} orientation={orientation} scratch />)}
        {gesture?.kind === "draw" && gesture.to && gesture.to !== gesture.from && (
          <ArrowMark
            arrow={{ from: gesture.from, to: gesture.to, color: props.drawColor ?? "#f0a31c" }}
            orientation={orientation}
          />
        )}
      </svg>

      {props.badge && props.lastMove && !drag && (
        <span className="sq board-badge" style={at(props.lastMove.to)}>
          <img src={BADGE_IMAGES[props.badge]} alt={BADGE_INFO[props.badge].label} />
        </span>
      )}

      {promoting && (
        <PromotionPicker
          to={promoting.to}
          orientation={orientation}
          onCancel={() => setPromoting(null)}
          onPick={(piece) => {
            setPromoting(null);
            onMove?.(promoting.from, promoting.to, piece);
          }}
        />
      )}
    </div>
  );
}

const ArrowMark = memo(function ArrowMark({
  arrow,
  orientation,
  scratch,
}: {
  arrow: Arrow;
  orientation: Side;
  scratch?: boolean;
}) {
  const { shaft, head } = arrowShape(arrow.from, arrow.to, orientation);
  return (
    <g opacity={0.82}>
      <path
        d={shaft}
        fill="none"
        stroke={arrow.color}
        strokeWidth={ARROW_WIDTH}
        strokeDasharray={scratch ? "0.22 0.1" : undefined}
      />
      <path d={head} fill={arrow.color} />
    </g>
  );
});

const Coordinates = memo(function Coordinates({ orientation }: { orientation: Side }) {
  const files = orientation === "w" ? FILES : [...FILES].reverse();
  const ranks = orientation === "w" ? RANKS : [...RANKS].reverse();
  return (
    <div className="board-coords" aria-hidden="true">
      {ranks.map((rank, i) => (
        <span key={rank} data-on={i % 2 ? "dark" : "light"} style={{ top: `${i * 12.5 + 0.6}%`, left: "0.6%" }}>
          {rank}
        </span>
      ))}
      {files.map((file, i) => (
        <span key={file} data-on={i % 2 ? "light" : "dark"} style={{ bottom: "0.5%", right: `${(7 - i) * 12.5 + 0.7}%` }}>
          {file}
        </span>
      ))}
    </div>
  );
});

function PromotionPicker(props: {
  to: string;
  orientation: Side;
  onPick: (piece: Promotion) => void;
  onCancel: () => void;
}) {
  const [x, y] = squareToXY(props.to, props.orientation);
  const color = props.to.endsWith("8") ? "w" : "b";
  const names = { q: "Queen", n: "Knight", r: "Rook", b: "Bishop" };
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => first.current?.focus(), []);
  return (
    <div
      className="promotion-shade"
      onPointerDown={(event) => {
        event.stopPropagation();
        if (event.target === event.currentTarget) props.onCancel();
      }}
      onKeyDown={(event) => event.key === "Escape" && props.onCancel()}
    >
      <div
        className="promotion"
        role="group"
        aria-label="Promote to"
        style={{ left: `${x * 12.5}%`, ...(y === 0 ? { top: 0 } : { bottom: 0, flexDirection: "column-reverse" }) }}
      >
        {PROMOTIONS.map((piece, i) => (
          <button key={piece} ref={i ? undefined : first} aria-label={names[piece]} onClick={() => props.onPick(piece)}>
            <img src={PIECE_IMAGES[color + piece.toUpperCase()]} alt="" draggable={false} />
          </button>
        ))}
      </div>
    </div>
  );
}
