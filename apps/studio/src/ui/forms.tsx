import { Board, formatDate, Icon, parsePlacement, PIECE_IMAGES, type BoardThemeId } from "@opening-studio/chess-ui";
import { START_FEN, type ChangelogEntry, type CopenMeta, type Side } from "@opening-studio/copen-format";
import { fenProblem } from "@opening-studio/copen-format/chess";
import { useId, useState, type FormEvent } from "react";
import { fileSlug, folderSlug, nameProblem, stripExtension, type LibraryFolder } from "../lib/library";
import { Modal } from "./dialogs";

const localToday = () => new Date().toLocaleDateString("sv");

// ---------------------------------------------------------------- study details

export type DetailsResult = Omit<CopenMeta, "updatedAt">;

export function DetailsDialog(props: {
  title: string;
  action: string;
  isNew?: boolean;
  initial: CopenMeta;
  close: (result: DetailsResult | null) => void;
}) {
  const [meta, setMeta] = useState<CopenMeta>(props.initial);
  const [summary, setSummary] = useState("");
  const set = (patch: Partial<CopenMeta>) => setMeta((m) => ({ ...m, ...patch }));
  const setEntry = (index: number, patch: Partial<ChangelogEntry>) =>
    set({ changelog: meta.changelog.map((entry, i) => (i === index ? { ...entry, ...patch } : entry)) });
  const { isNew } = props;
  const suggested = [meta.opening, meta.line].filter(Boolean).join(": ");

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const { updatedAt: _, ...rest } = meta;
    const pending = summary.trim() ? [{ date: localToday(), summary: summary.trim() }] : [];
    props.close({
      ...rest,
      title: meta.title.trim() || suggested || "Untitled study",
      changelog: [...pending, ...meta.changelog.filter((e) => e.summary.trim() && e.date)],
    });
  };

  return (
    <Modal title={props.title} onClose={() => props.close(null)}>
      <form onSubmit={submit}>
        <div className="form-grid">
          <label className="field">
            <span>Opening</span>
            <input data-autofocus={isNew || undefined} value={meta.opening} placeholder="Sicilian Defense" onChange={(e) => set({ opening: e.target.value })} />
          </label>
          <label className="field">
            <span>Line</span>
            <input value={meta.line} placeholder="Najdorf, English Attack" onChange={(e) => set({ line: e.target.value })} />
          </label>
          <label className="field field-wide">
            <span>Title</span>
            <input value={meta.title} placeholder={suggested || "Shown in Reels and on the catalog card"} onChange={(e) => set({ title: e.target.value })} />
          </label>
          <fieldset className="field">
            <legend>Repertoire for</legend>
            <div className="segments">
              {(["w", "b"] as Side[]).map((side) => (
                <label key={side}>
                  <input type="radio" name="side" checked={meta.side === side} onChange={() => set({ side })} />
                  <span>{side === "w" ? "White" : "Black"}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <label className="field">
            <span>Author</span>
            <input value={meta.author} onChange={(e) => set({ author: e.target.value })} />
          </label>
          <label className="field">
            <span>Stage</span>
            <input value={meta.stage} onChange={(e) => set({ stage: e.target.value })} />
          </label>
          <label className="field">
            <span>Preview length, in half-moves</span>
            <input
              type="number"
              min={0}
              max={200}
              required
              value={meta.previewPlies}
              onChange={(e) => set({ previewPlies: Math.max(0, Math.round(e.target.valueAsNumber) || 0) })}
            />
          </label>
        </div>

        {!isNew && (
          <section className="changelog-edit">
            <h3>Changelog</h3>
            <label className="field">
              <span>What changed today</span>
              <input data-autofocus value={summary} placeholder="Added 9. Qe2 sideline" onChange={(e) => setSummary(e.target.value)} />
            </label>
            {meta.changelog.map((entry, i) => (
              <div className="changelog-row" key={i}>
                <input
                  type="date"
                  aria-label="Date"
                  value={entry.date.slice(0, 10)}
                  onChange={(e) => setEntry(i, { date: e.target.value })}
                />
                <input aria-label="Summary" value={entry.summary} onChange={(e) => setEntry(i, { summary: e.target.value })} />
                <button
                  type="button"
                  className="btn btn-quiet btn-icon"
                  aria-label={`Remove entry from ${formatDate(entry.date)}`}
                  onClick={() => set({ changelog: meta.changelog.filter((_, n) => n !== i) })}
                >
                  <Icon name="trash" size={16} />
                </button>
              </div>
            ))}
          </section>
        )}
        <footer>
          <button type="button" className="btn" onClick={() => props.close(null)}>
            Cancel
          </button>
          <button className="btn btn-primary">{props.action}</button>
        </footer>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------- save as

export function SaveAsDialog(props: {
  folders: LibraryFolder[];
  meta: CopenMeta;
  path: string | null;
  close: (result: { folder: string; name: string } | null) => void;
}) {
  const [currentFolder, currentName] = props.path?.split("/") ?? [];
  const [folder, setFolder] = useState(currentFolder ?? folderSlug(props.meta.opening));
  const [name, setName] = useState(
    currentName ? stripExtension(currentName) : fileSlug(props.meta.line || props.meta.title),
  );
  const listId = useId();
  const problem = nameProblem(folder) ?? nameProblem(name);
  return (
    <Modal title="Save as" size="small" onClose={() => props.close(null)}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!problem) props.close({ folder: folder.trim(), name: `${stripExtension(name.trim())}.copen` });
        }}
      >
        <label className="field">
          <span>Opening folder (existing or new)</span>
          <input list={listId} value={folder} onChange={(e) => setFolder(e.target.value)} />
          <datalist id={listId}>
            {props.folders.map((f) => (
              <option key={f.name} value={f.name} />
            ))}
          </datalist>
        </label>
        <label className="field">
          <span>File name</span>
          <span className="input-suffix">
            <input data-autofocus value={name} onChange={(e) => setName(e.target.value)} />
            <i>.copen</i>
          </span>
        </label>
        <small className="field-error" role="alert">
          {problem}
        </small>
        <footer>
          <button type="button" className="btn" onClick={() => props.close(null)}>
            Cancel
          </button>
          <button className="btn btn-primary" disabled={!!problem}>
            Save
          </button>
        </footer>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------- position setup

const CASTLING = [
  { right: "K", label: "White O-O", king: ["e1", "wK"], rook: ["h1", "wR"] },
  { right: "Q", label: "White O-O-O", king: ["e1", "wK"], rook: ["a1", "wR"] },
  { right: "k", label: "Black O-O", king: ["e8", "bK"], rook: ["h8", "bR"] },
  { right: "q", label: "Black O-O-O", king: ["e8", "bK"], rook: ["a8", "bR"] },
] as const;

function placementFen(pieces: ReadonlyMap<string, string>): string {
  const rows: string[] = [];
  for (let rank = 8; rank >= 1; rank--) {
    let row = "";
    let gap = 0;
    for (const file of "abcdefgh") {
      const code = pieces.get(`${file}${rank}`);
      if (!code) gap++;
      else {
        row += (gap || "") + (code[0] === "w" ? code[1]! : code[1]!.toLowerCase());
        gap = 0;
      }
    }
    rows.push(row + (gap || ""));
  }
  return rows.join("/");
}

const looksLikeBoard = (fen: string) => {
  const rows = fen.trim().split(/\s+/)[0]!.split("/");
  return (
    rows.length === 8 &&
    rows.every((r) => /^[1-8pnbrqkPNBRQK]+$/.test(r) && [...r].reduce((n, c) => n + (Number(c) || 1), 0) === 8)
  );
};

export function PositionDialog(props: {
  initial: string;
  theme: BoardThemeId;
  orientation: Side;
  close: (fen: string | null) => void;
}) {
  const [fen, setFen] = useState(props.initial);
  const [tool, setTool] = useState<string>("wP");
  const board = looksLikeBoard(fen) ? fen.trim() : "8/8/8/8/8/8/8/8 w - - 0 1";
  const pieces = parsePlacement(board);
  const [, turn = "w", rights = "-"] = board.split(/\s+/);
  const possible = (c: (typeof CASTLING)[number]) =>
    pieces.get(c.king[0]) === c.king[1] && pieces.get(c.rook[0]) === c.rook[1];
  const problem = looksLikeBoard(fen) ? fenProblem(fen.trim()) : "the board part must describe 8 rows of 8 squares";

  const compose = (next: { pieces?: ReadonlyMap<string, string>; turn?: string; rights?: string }) => {
    const placed = next.pieces ?? pieces;
    const wanted = next.rights ?? rights;
    const allowed = CASTLING.filter(
      (c) => wanted.includes(c.right) && placed.get(c.king[0]) === c.king[1] && placed.get(c.rook[0]) === c.rook[1],
    );
    setFen(`${placementFen(placed)} ${next.turn ?? turn} ${allowed.map((c) => c.right).join("") || "-"} - 0 1`);
  };
  const onDraw = (from: string, to: string) => {
    const next = new Map(pieces);
    if (from === to) {
      if (tool === "erase" || next.get(from) === tool) next.delete(from);
      else next.set(from, tool);
    } else if (next.has(from)) {
      next.set(to, next.get(from)!);
      next.delete(from);
    }
    compose({ pieces: next });
  };

  return (
    <Modal title="Set up a position" onClose={() => props.close(null)}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!problem) props.close(fen.trim());
        }}
      >
        <div className="position">
          <Board
            fen={board}
            orientation={props.orientation}
            theme={props.theme}
            drawMode
            drawColor="#3c8fd0"
            onDraw={onDraw}
            label="Position being set up"
          />
          <div className="position-side">
            <div className="palette" role="group" aria-label="Piece to place">
              {["K", "Q", "R", "B", "N", "P"].flatMap((p) =>
                ["w", "b"].map((color) => (
                  <button
                    key={color + p}
                    type="button"
                    aria-pressed={tool === color + p}
                    aria-label={`${color === "w" ? "White" : "Black"} ${{ K: "king", Q: "queen", R: "rook", B: "bishop", N: "knight", P: "pawn" }[p]}`}
                    onClick={() => setTool(color + p)}
                  >
                    <img src={PIECE_IMAGES[color + p]} alt="" />
                  </button>
                )),
              )}
              <button type="button" className="palette-erase" aria-pressed={tool === "erase"} onClick={() => setTool("erase")}>
                Eraser
              </button>
            </div>
            <fieldset className="field">
              <legend>To move</legend>
              <div className="segments">
                {["w", "b"].map((side) => (
                  <label key={side}>
                    <input type="radio" name="turn" checked={turn === side} onChange={() => compose({ turn: side })} />
                    <span>{side === "w" ? "White" : "Black"}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset className="field checks">
              <legend>Castling still allowed</legend>
              {CASTLING.map((c) => (
                <label key={c.right}>
                  <input
                    type="checkbox"
                    disabled={!possible(c)}
                    checked={rights.includes(c.right)}
                    onChange={(e) =>
                      compose({ rights: e.target.checked ? rights + c.right : rights.replace(c.right, "") })
                    }
                  />
                  {c.label}
                </label>
              ))}
            </fieldset>
            <div className="button-pair">
              <button type="button" className="btn" onClick={() => setFen(START_FEN)}>
                Starting position
              </button>
              <button type="button" className="btn" onClick={() => compose({ pieces: new Map() })}>
                Clear board
              </button>
            </div>
          </div>
        </div>
        <label className="field">
          <span>FEN</span>
          <input className="fen" spellCheck={false} value={fen} onChange={(e) => setFen(e.target.value)} />
          <small className="field-error" role="status">
            {problem && `Not usable yet: ${problem}.`}
          </small>
        </label>
        <footer>
          <button type="button" className="btn" onClick={() => props.close(null)}>
            Cancel
          </button>
          <button className="btn btn-primary" disabled={!!problem}>
            Study this position
          </button>
        </footer>
      </form>
    </Modal>
  );
}
