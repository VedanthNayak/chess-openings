import {
  Board,
  BADGE_IMAGES,
  BADGE_INFO,
  Changelog,
  DRAW_COLORS,
  EMPTY_DRAWING,
  EvalBar,
  evalView,
  formatDate,
  Icon,
  lastMoveOf,
  Logo,
  Markdown,
  MoveTree,
  NAV_KEYS,
  navigate,
  playArrival,
  preloadSounds,
  SideChip,
  Splitter,
  stopEffect,
  studyLine,
  toggleMark,
  useHotkeys,
  usePanelSize,
  type NavStep,
} from "@opening-studio/chess-ui";
import { moveLabel, type CopenFile, type Side } from "@opening-studio/copen-format";
import { openCopen, positionStatus, tryMove } from "@opening-studio/copen-format/chess";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";

const messageOf = (error: unknown) => (error instanceof Error ? error.message : "This file could not be opened.");

/** Address given by a catalog link, such as `?src=../openings/Folder/file.copen`. */
function linkedFile(): URL | null {
  const source = new URLSearchParams(location.search).get("src");
  if (!source) return null;
  const url = URL.parse(source, location.href);
  return url && /^https?:$/.test(url.protocol) ? url : null;
}

/** The combined site build puts the viewer in a folder of the store. Set VITE_STORE_URL to host it elsewhere. */
const STORE_URL = import.meta.env.VITE_STORE_URL ?? (import.meta.env.DEV ? "http://localhost:5175/" : "../");

export function App() {
  const [file, setFile] = useState<CopenFile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(() => linkedFile() !== null);
  const [dragging, setDragging] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  /** Set once the reader opens a file of their own, which must not be swapped for the linked one. */
  const replaced = useRef(false);
  const openOwn = (blob: Blob) => {
    replaced.current = true;
    void blob.arrayBuffer().then((b) => open(new Uint8Array(b)));
  };

  const open = useCallback((bytes: Uint8Array) => {
    try {
      setFile(openCopen(bytes));
      setError(null);
    } catch (e) {
      setError(messageOf(e));
    }
  }, []);

  useEffect(() => {
    const url = linkedFile();
    if (!url) return;
    const abort = new AbortController();
    let shown = "";
    const load = () => {
      if (document.hidden) return;
      fetch(url, { signal: abort.signal, cache: "no-cache" })
        .then(async (response) => {
          if (!response.ok) throw new Error("That opening is no longer at this address.");
          const bytes = new Uint8Array(await response.arrayBuffer());
          // Reopen only when the file changed, so returning to the tab keeps your place in the moves.
          if (shown === bytes.join()) return;
          if (!replaced.current) open(bytes);
          shown = bytes.join();
          setLoading(false);
        })
        .catch((e: unknown) => {
          if (abort.signal.aborted || shown) return;
          setError(e instanceof TypeError ? "That file could not be reached. Download it, then drop it here." : messageOf(e));
          setLoading(false);
        });
    };
    load();
    window.addEventListener("focus", load);
    document.addEventListener("visibilitychange", load);
    return () => {
      abort.abort();
      window.removeEventListener("focus", load);
      document.removeEventListener("visibilitychange", load);
    };
  }, [open]);

  useEffect(() => {
    document.title = file ? `${file.meta.title || "Untitled study"} - Opening Viewer` : "Opening Viewer";
  }, [file]);

  // The whole window accepts a drop, so a near miss does not make the browser navigate to the file.
  useEffect(() => {
    const over = (event: DragEvent) => {
      if (!event.dataTransfer?.types.includes("Files")) return;
      event.preventDefault();
      setDragging(true);
    };
    const leave = (event: DragEvent) => {
      if (!event.relatedTarget) setDragging(false);
    };
    const drop = (event: DragEvent) => {
      event.preventDefault();
      setDragging(false);
      const dropped = event.dataTransfer?.files[0];
      if (dropped) openOwn(dropped);
    };
    window.addEventListener("dragover", over);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragover", over);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", drop);
    };
  }, [open]);

  return (
    <div className="viewer" data-dragging={dragging || undefined}>
      <header className="bar">
        {linkedFile() ? (
          <a className="btn back" href={STORE_URL}>
            <Icon name="previous" /> All openings
          </a>
        ) : (
          <span className="brand">
            <Logo size={24} /> Opening Viewer
          </span>
        )}
        {file && (
          <button type="button" className="btn" onClick={() => picker.current?.click()}>
            <Icon name="folder" /> Open another
          </button>
        )}
      </header>
      <input
        ref={picker}
        type="file"
        // iOS greys out files whose type it does not know, so the filter also allows any type.
        accept=".copen,application/x-copen,application/octet-stream"
        hidden
        onChange={(event) => {
          const picked = event.target.files?.[0];
          event.target.value = "";
          if (picked) openOwn(picked);
        }}
      />
      {error && (
        <p className="load-error" role="alert">
          {error}
        </p>
      )}
      {file ? (
        <Study key={`${file.meta.updatedAt}${file.meta.title}`} file={file} />
      ) : (
        <main className="drop">
          {loading ? (
            <p>Opening the study.</p>
          ) : (
            <button type="button" className="drop-zone" onClick={() => picker.current?.click()}>
              <EmptyBoard />
              <strong>Drop a .copen file here</strong>
              <span>or choose one from your device</span>
            </button>
          )}
          <p className="drop-note">The file stays on your device. Nothing is uploaded, and nothing you do here changes it.</p>
        </main>
      )}
    </div>
  );
}

const START = new Map<string, string[]>();
const EmptyBoard = () => (
  <div className="drop-board" aria-hidden="true">
    <Board fen="8/8/8/8/8/8/8/8 w - - 0 1" orientation="w" coordinates={false} dests={START} />
  </div>
);

/** A choice remembered in this browser. On unless the reader turned it off. */
function useSwitch(name: string): [boolean, (on: boolean) => void] {
  const key = `copen:${name}`;
  const [on, setOn] = useState(() => localStorage.getItem(key) !== "off");
  return [
    on,
    (next) => {
      setOn(next);
      localStorage.setItem(key, next ? "on" : "off");
    },
  ];
}

function Study({ file }: { file: CopenFile }) {
  const { meta, tree } = file;
  const [currentId, setCurrentId] = useState(tree.rootId);
  const [orientation, setOrientation] = useState<Side>(meta.side);
  const [scratch, setScratch] = useState(EMPTY_DRAWING);
  const [drawMode, setDrawMode] = useState(false);
  const [color, setColor] = useState<string>(DRAW_COLORS[3].value);
  const node = tree.nodes[currentId]!;
  const boardBox = useRef<HTMLDivElement>(null);
  const noteBox = useRef<HTMLElement>(null);
  const [boardWidth, setBoardWidth] = usePanelSize("viewer-board");
  const [noteHeight, setNoteHeight] = usePanelSize("viewer-note");
  const sizes = {
    ...(boardWidth && { "--board": `${boardWidth}px` }),
    ...(noteHeight && { "--note": `${noteHeight}px` }),
  } as CSSProperties;

  const [moveSounds, setMoveSounds] = useSwitch("viewer-move-sounds");
  const [effects, setEffects] = useSwitch("viewer-effects");
  const hasEffects = useMemo(() => Object.values(tree.nodes).some((n) => n.sound), [tree]);
  useEffect(() => {
    preloadSounds();
    return stopEffect;
  }, []);

  const go = useCallback(
    (id: string) => {
      if (id === currentId) return;
      setCurrentId(id);
      setScratch(EMPTY_DRAWING);
      if (tree.nodes[currentId]?.parentId === id) stopEffect();
      else playArrival(file, id, { moves: moveSounds, effects });
    },
    [file, tree, currentId, moveSounds, effects],
  );
  const flip = () => setOrientation((o) => (o === "w" ? "b" : "w"));

  useHotkeys((event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return false;
    const step = NAV_KEYS[event.key];
    if (step) go(navigate(tree, currentId, step));
    else if (event.key.toLowerCase() === "f") flip();
    else if (event.key.toLowerCase() === "c") setScratch(EMPTY_DRAWING);
    else return false;
    return true;
  });

  // Only moves that are in the study can be played, which doubles as a way to test yourself.
  const replies = useMemo(
    () => node.childrenIds.map((id) => ({ id, move: tryMove(node.fen, tree.nodes[id]!.san)! })),
    [node, tree],
  );
  const dests = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const { move } of replies) map.set(move.from, [...(map.get(move.from) ?? []), move.to]);
    return map;
  }, [replies]);
  const lastMove = useMemo(() => lastMoveOf(tree, currentId), [tree, currentId]);
  const checkSquare = useMemo(() => positionStatus(node.fen).checkSquare, [node.fen]);

  const step = (name: NavStep, label: string) => {
    const target = navigate(tree, currentId, name);
    return (
      <button type="button" className="btn btn-icon" disabled={target === currentId} aria-label={label} title={label} onClick={() => go(target)}>
        <Icon name={name as "next"} size={22} />
      </button>
    );
  };
  const where = studyLine(meta);

  return (
    <main className="study" style={sizes}>
      <div className="study-board" ref={boardBox}>
        <div className="board-frame">
          <EvalBar view={evalView(node)} orientation={orientation} />
          <Board
            fen={node.fen}
            orientation={orientation}
            lastMove={lastMove}
            checkSquare={checkSquare}
            badge={node.badge}
            arrows={node.arrows}
            highlights={node.highlights}
            scratchArrows={scratch.arrows}
            scratchHighlights={scratch.highlights}
            dests={dests}
            onMove={(from, to, promotion) => {
              const reply = replies.find(({ move }) => move.uci === from + to + (promotion ?? ""));
              if (reply) go(reply.id);
            }}
            onDraw={(from, to) => setScratch((s) => toggleMark(s, from, to, color))}
            drawColor={color}
            drawMode={drawMode}
          />
        </div>
        <div className="board-controls">
          <div>
            {step("start", "Start")}
            {step("previous", "Previous move")}
            {step("next", "Next move")}
            {step("end", "End of line")}
          </div>
          <div>
            <button type="button" className="btn btn-icon" aria-label="Flip board" title="Flip board (F)" onClick={flip}>
              <Icon name="flip" />
            </button>
            <button
              type="button"
              className="btn btn-icon"
              aria-pressed={drawMode}
              aria-label="Draw arrows"
              title="Draw arrows. The right mouse button always draws."
              onClick={() => setDrawMode(!drawMode)}
            >
              <Icon name="pencil" />
            </button>
          </div>
        </div>
        <div className="sound-switches">
          <label>
            <input type="checkbox" checked={moveSounds} onChange={(event) => setMoveSounds(event.target.checked)} />
            Move sounds
          </label>
          {hasEffects && (
            <label>
              <input
                type="checkbox"
                checked={effects}
                onChange={(event) => {
                  setEffects(event.target.checked);
                  if (!event.target.checked) stopEffect();
                }}
              />
              Special sound effects
            </label>
          )}
        </div>
        {(drawMode || scratch.arrows.length + scratch.highlights.length > 0) && (
          <div className="scratch-tools">
            {DRAW_COLORS.map((c) => (
              <button key={c.value} type="button" className="swatch" aria-label={c.name} aria-pressed={color === c.value} style={{ background: c.value }} onClick={() => setColor(c.value)} />
            ))}
            <button type="button" className="btn btn-quiet" onClick={() => setScratch(EMPTY_DRAWING)} title="Clear (C)">
              Clear my arrows
            </button>
          </div>
        )}
        {meta.changelog.length > 0 && (
          <section className="study-log">
            <h2>What changed</h2>
            <Changelog entries={meta.changelog} />
          </section>
        )}
      </div>

      <Splitter
        target={boardBox}
        axis="x"
        min={260}
        max={() => window.innerWidth - 360}
        label="Resize the board"
        onResize={setBoardWidth}
      />

      <div className="study-side">
        <header className="study-title">
          <h1>{meta.title || "Untitled study"}</h1>
          <p>
            <SideChip side={meta.side} />
            {where && <span>{where}</span>}
            {meta.author && <span>By {meta.author}</span>}
            <span>Updated {formatDate(meta.updatedAt)}</span>
          </p>
        </header>
        <section className="study-note" ref={noteBox} aria-live="polite">
          <h2>
            {node.badge && <img src={BADGE_IMAGES[node.badge]} alt={BADGE_INFO[node.badge].label} title={BADGE_INFO[node.badge].label} />}
            {moveLabel(node) || "Starting position"}
          </h2>
          {node.tags.length > 0 && (
            <div className="tags">
              {node.tags.map((tag) => (
                <span key={tag} className="tag">
                  {tag}
                </span>
              ))}
            </div>
          )}
          {node.noteMd.trim() ? <Markdown source={node.noteMd} /> : <p className="quiet">No note on this move.</p>}
        </section>

        <Splitter
          target={noteBox}
          axis="y"
          min={90}
          max={() => window.innerHeight - 260}
          label="Resize the note"
          onResize={setNoteHeight}
        />
        <section className="study-moves" aria-label="Moves">
          <MoveTree tree={tree} currentId={currentId} onSelect={go} />
        </section>
      </div>
    </main>
  );
}
