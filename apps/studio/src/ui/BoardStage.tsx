import {
  Board,
  BOARD_THEMES,
  DRAW_COLORS,
  EvalBar,
  evalView,
  Icon,
  lastMoveOf,
  navigate,
  type BoardThemeId,
  type NavStep,
} from "@opening-studio/chess-ui";
import { legalDests, positionStatus } from "@opening-studio/copen-format/chess";
import { useMemo } from "react";
import { stopSweep, sweepStudy, useSweep } from "../engine/useEngine";
import { draw, flipBoard, goTo, playMove, useApp, useSettings, type Tab } from "../state";
import { playSound, type SoundStyle } from "../lib/sound";
import { attempt } from "./dialogs";

export function BoardStage({ tab }: { tab: Tab }) {
  const settings = useSettings();
  const drawMode = useApp((s) => s.drawMode);
  const live = useApp((s) => s.live);
  const { tree } = tab.file;
  const node = tree.nodes[tab.currentId]!;
  const dests = useMemo(() => legalDests(node.fen), [node.fen]);
  const status = useMemo(() => positionStatus(node.fen), [node.fen]);
  const lastMove = useMemo(() => lastMoveOf(tree, node.id), [tree, node.id]);
  const evaluation = evalView(live?.nodeId === node.id ? { ...node, ...live.score } : node);

  return (
    <main className="stage">
      <div className="board-frame">
        <EvalBar view={evaluation} orientation={tab.orientation} />
        <Board
          key={tab.id}
          fen={node.fen}
          orientation={tab.orientation}
          theme={settings.theme}
          coordinates={settings.coordinates}
          lastMove={lastMove}
          checkSquare={status.checkSquare}
          badge={node.badge}
          arrows={node.arrows}
          highlights={node.highlights}
          scratchArrows={tab.scratch.arrows}
          scratchHighlights={tab.scratch.highlights}
          dests={dests}
          onMove={(from, to, promotion) => playMove({ from, to, promotion })}
          onDraw={draw}
          drawColor={settings.drawColor}
          drawMode={drawMode}
        />
      </div>
      <StageControls tab={tab} />
    </main>
  );
}

function StageControls({ tab }: { tab: Tab }) {
  const settings = useSettings();
  const drawMode = useApp((s) => s.drawMode);
  const { tree } = tab.file;
  const step = (name: NavStep, label: string, key: string) => {
    const target = navigate(tree, tab.currentId, name);
    return (
      <button
        type="button"
        className="btn btn-icon"
        disabled={target === tab.currentId}
        aria-label={label}
        title={`${label} (${key})`}
        onClick={() => goTo(target)}
      >
        <Icon name={name as "start" | "previous" | "next" | "end"} size={20} />
      </button>
    );
  };
  return (
    <div className="stage-controls">
      <div className="control-row">
        <div className="nav-buttons">
          {step("start", "Start", "Home")}
          {step("previous", "Previous move", "Left arrow")}
          {step("next", "Next move", "Right arrow")}
          {step("end", "End of line", "End")}
        </div>
        <button type="button" className="btn" onClick={flipBoard} title="Flip board (F)">
          <Icon name="flip" /> Flip board
        </button>
        <div className="draw-tools">
          <button
            type="button"
            className="btn btn-quiet btn-icon"
            aria-pressed={drawMode}
            aria-label="Draw with the left button"
            title="Draw with the left button. The right button always draws."
            onClick={() => useApp.setState({ drawMode: !drawMode })}
          >
            <Icon name="pencil" />
          </button>
          <div className="swatches" role="group" aria-label="Arrow colour">
            {DRAW_COLORS.map((color) => (
              <button
                key={color.value}
                type="button"
                aria-label={color.name}
                title={color.name}
                aria-pressed={settings.drawColor === color.value}
                style={{ background: color.value }}
                onClick={() => settings.set({ drawColor: color.value })}
              />
            ))}
          </div>
          <div className="segments" role="radiogroup" aria-label="Arrows are">
            {(["saved", "scratch"] as const).map((target) => (
              <label key={target} title={target === "saved" ? "Arrows are kept with this move" : "Arrows vanish on the next move, or with C"}>
                <input type="radio" name="draw-target" checked={settings.drawTarget === target} onChange={() => settings.set({ drawTarget: target })} />
                <span>{target === "saved" ? "Saved" : "Scratch"}</span>
              </label>
            ))}
          </div>
        </div>
      </div>
      <div className="control-row control-row-quiet">
        <EngineControl tab={tab} />
        <label>
          <span className="visually-hidden">Board colours</span>
          <select value={settings.theme} onChange={(e) => settings.set({ theme: e.target.value as BoardThemeId })}>
            {Object.entries(BOARD_THEMES).map(([id, theme]) => (
              <option key={id} value={id}>
                {theme.name}
              </option>
            ))}
          </select>
        </label>
        <Toggle label="Coordinates" on={settings.coordinates} set={(coordinates) => settings.set({ coordinates })} />
        <label>
          <span className="visually-hidden">Move sounds</span>
          <select
            value={settings.soundStyle}
            onChange={(e) => {
              const soundStyle = e.target.value as SoundStyle;
              settings.set({ soundStyle });
              playSound("move", soundStyle);
            }}
          >
            <option value="snappy">Snappy sounds</option>
            <option value="wooden">Wooden sounds</option>
            <option value="soft">Soft sounds</option>
            <option value="off">No sounds</option>
          </select>
        </label>
        <Toggle
          label="Auto-orient"
          hint="Turn the board to the side the study is for when it opens"
          on={settings.autoOrient}
          set={(autoOrient) => settings.set({ autoOrient })}
        />
      </div>
    </div>
  );
}

function Toggle(props: { label: string; hint?: string; on: boolean; set: (on: boolean) => void }) {
  return (
    <label className="toggle" title={props.hint}>
      <input type="checkbox" checked={props.on} onChange={(event) => props.set(event.target.checked)} />
      {props.label}
    </label>
  );
}

function EngineControl({ tab }: { tab: Tab }) {
  const on = useSettings((s) => s.engine);
  const set = useSettings((s) => s.set);
  const status = useApp((s) => s.engineStatus);
  const depth = useApp((s) => s.live?.depth);
  const sweep = useSweep();
  return (
    <>
      <Toggle label="Engine" hint="Fills the evaluation bar and move badges" on={on} set={(engine) => set({ engine })} />
      {sweep ? (
        <button type="button" className="link" onClick={stopSweep}>
          Rating {sweep.done} of {sweep.total}. Stop
        </button>
      ) : (
        on && (
          <button type="button" className="link" title="Score every move that has no badge yet" onClick={() => attempt(() => sweepStudy(tab))}>
            Rate all moves
          </button>
        )
      )}
      {/* Always present at a fixed width, so the controls and the board never shift while it changes. */}
      <span className="engine-status" role="status" title={status === "failed" ? "The engine could not start" : undefined}>
        {!on || sweep || status === "idle" ? "" : status === "failed" ? "No engine" : depth ? `Depth ${depth}` : "Thinking"}
      </span>
    </>
  );
}
