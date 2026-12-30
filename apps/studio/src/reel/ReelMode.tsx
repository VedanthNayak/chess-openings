import {
  DRAW_COLORS,
  evalView,
  Icon,
  lastMoveOf,
  markdownToText,
  MoveTree,
  navigate,
  studyLine,
  type NavStep,
} from "@opening-studio/chess-ui";
import { moveLabel } from "@opening-studio/copen-format";
import { positionStatus } from "@opening-studio/copen-format/chess";
import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { exportFile } from "../lib/platform";
import { stopSweep, sweepStudy } from "../engine/useEngine";
import { fileSlug } from "../lib/library";
import { attempt, confirmDialog, notify } from "../ui/dialogs";
import { clearScratch, drawScratch, flipBoard, goTo, useApp, useSettings, type Tab } from "../state";
import { loadReelAssets, REEL_HEIGHT, REEL_WIDTH, ReelComposer, type ReelScene } from "./composer";
import { AudioMix, listMicrophones, recordingFormats, REEL_FPS, startRecording, type Recording, type RecordingFormat } from "./recorder";

type Phase = { name: "ready" } | { name: "countdown"; left: number } | { name: "recording" } | { name: "saving" };
interface Take {
  url: string;
  blob: Blob;
  format: RecordingFormat;
}

function useScene(tab: Tab): ReelScene {
  const { theme, coordinates } = useSettings();
  const live = useApp((s) => s.live);
  const { meta, tree } = tab.file;
  const node = tree.nodes[tab.currentId]!;
  return useMemo(() => {
    const title = meta.title || meta.line || meta.opening || "Untitled study";
    const subtitle = studyLine({ ...meta, title });
    return {
      title,
      subtitle: subtitle || (meta.side === "w" ? "A repertoire for White" : "A repertoire for Black"),
      fen: node.fen,
      orientation: tab.orientation,
      theme,
      coordinates,
      lastMove: lastMoveOf(tree, node.id),
      checkSquare: positionStatus(node.fen).checkSquare,
      badge: node.badge,
      arrows: [...node.arrows, ...tab.scratch.arrows],
      highlights: [...node.highlights, ...tab.scratch.highlights],
      evaluation: evalView(live?.nodeId === node.id ? { ...node, ...live.score } : node),
      moveLabel: moveLabel(node),
      tags: node.tags,
      note: markdownToText(node.noteMd),
    };
  }, [meta, tree, node, tab.orientation, tab.scratch, theme, coordinates, live]);
}

export function ReelMode({ tab, onExit }: { tab: Tab; onExit: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const composer = useRef<ReelComposer | null>(null);
  const scene = useScene(tab);
  const latest = useRef(scene);
  latest.current = scene;
  const [drawFrom, setDrawFrom] = useState<string | null>(null);
  const [guides, setGuides] = useState(true);

  const formats = useMemo(recordingFormats, []);
  const [format, setFormat] = useState<RecordingFormat | undefined>(formats[0]);
  const [phase, setPhase] = useState<Phase>({ name: "ready" });
  const recording = useRef<Recording | null>(null);
  const [take, setTake] = useState<Take | null>(null);
  const audio = useMicrophone();

  // One loop paints the canvas at the recording rate, whether or not a take is running.
  useEffect(() => {
    let frame = 0;
    let last = 0;
    let running = true;
    void loadReelAssets().then((images) => {
      if (!running || !canvas.current) return;
      const painter = new ReelComposer(canvas.current, images);
      painter.setScene(latest.current, performance.now());
      composer.current = painter;
      const paint = (now: number) => {
        frame = requestAnimationFrame(paint);
        // Faster screens skip refreshes evenly. The slack keeps a 60 Hz screen from missing any.
        const interval = 1000 / REEL_FPS;
        if (now - last < interval - 2) return;
        last = now - last > interval * 2 ? now : last + interval;
        painter.draw(now);
      };
      frame = requestAnimationFrame(paint);
    });
    return () => {
      running = false;
      cancelAnimationFrame(frame);
      composer.current = null;
    };
  }, []);
  // Scores the whole study up front, so the evaluation bar is ready before the camera rolls.
  useEffect(() => {
    if (useSettings.getState().engine) void sweepStudy(tab).catch(() => undefined);
    return () => {
      stopSweep();
      useApp.setState({ recording: false });
    };
  }, []);
  const rolling = phase.name === "countdown" || phase.name === "recording";
  useEffect(() => {
    if (rolling) stopSweep();
    useApp.setState({ recording: rolling });
  }, [rolling]);

  useEffect(() => composer.current?.setScene(scene, performance.now()), [scene]);

  useEffect(() => {
    if (phase.name !== "countdown") return;
    const timer = setTimeout(() => {
      if (phase.left > 1) return setPhase({ name: "countdown", left: phase.left - 1 });
      try {
        recording.current = startRecording(canvas.current!, audio.mix.current!.track, format!);
        setPhase({ name: "recording" });
      } catch (error) {
        notify(`Recording could not start: ${error instanceof Error ? error.message : error}`, true);
        setPhase({ name: "ready" });
      }
    }, 1000);
    return () => clearTimeout(timer);
  }, [phase]);

  useEffect(() => () => void recording.current?.stop(), []);
  useEffect(() => () => void (take && URL.revokeObjectURL(take.url)), [take]);

  const stop = () =>
    attempt(async () => {
      const current = recording.current;
      if (!current) return;
      recording.current = null;
      setPhase({ name: "saving" });
      try {
        const blob = await current.stop();
        setTake({ url: URL.createObjectURL(blob), blob, format: format! });
      } finally {
        setPhase({ name: "ready" });
      }
    });

  const exit = () =>
    attempt(async () => {
      if (phase.name === "recording" || take) {
        const leave = await confirmDialog({
          title: "Leave Reel mode?",
          body: take ? "The last take is discarded unless you have downloaded it." : "The recording in progress will be discarded.",
          action: "Leave",
          danger: true,
        });
        if (!leave) return;
      }
      onExit();
    });

  const squareAt = (event: PointerEvent) => {
    const box = canvas.current!.getBoundingClientRect();
    const scale = REEL_WIDTH / box.width;
    return composer.current?.squareAt((event.clientX - box.left) * scale, (event.clientY - box.top) * scale) ?? null;
  };
  const busy = phase.name !== "ready";
  const step = (name: NavStep, label: string) => (
    <button type="button" className="btn btn-icon" aria-label={label} title={label} onClick={() => goTo(navigate(tab.file.tree, tab.currentId, name))}>
      <Icon name={name as "previous"} size={20} />
    </button>
  );

  return (
    <div className="reel">
      <div className="reel-stage">
        <div className="reel-phone">
          <canvas
            ref={canvas}
            width={REEL_WIDTH}
            height={REEL_HEIGHT}
            role="img"
            aria-label="Reel preview"
            onContextMenu={(event) => event.preventDefault()}
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId);
              setDrawFrom(squareAt(event));
            }}
            onPointerUp={(event) => {
              const to = squareAt(event);
              if (drawFrom && to) drawScratch(drawFrom, to);
              setDrawFrom(null);
            }}
          />
          {guides && phase.name !== "recording" && (
            <div className="reel-guides" aria-hidden="true">
              <i>Covered by Instagram</i>
              <i>Covered by Instagram</i>
            </div>
          )}
          {phase.name === "countdown" && (
            <div className="reel-countdown" role="timer" aria-live="assertive">
              <span key={phase.left}>{phase.left}</span>
            </div>
          )}
        </div>
      </div>

      <aside className="reel-controls">
        <button type="button" className="btn btn-quiet reel-exit" onClick={exit}>
          <Icon name="previous" /> Back to editing
        </button>

        {phase.name === "recording" ? (
          <button type="button" className="btn btn-danger reel-record" onClick={stop}>
            <i className="stop-mark" /> Stop <Elapsed since={recording.current!.startedAt} />
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-primary reel-record"
            disabled={phase.name === "saving" || !format}
            onClick={() => setPhase(phase.name === "countdown" ? { name: "ready" } : { name: "countdown", left: 3 })}
          >
            {phase.name === "countdown" ? "Cancel" : phase.name === "saving" ? "Finishing" : "Record"}
          </button>
        )}
        {!format && <p className="reel-note">This window cannot record video. Open Studio in Chrome or Edge to record.</p>}

        {take && !busy && (
          <section className="reel-take">
            <h2>Last take</h2>
            <video src={take.url} controls playsInline />
            <div className="button-pair">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() =>
                  attempt(async () => {
                    const name = `${fileSlug(scene.title)}.${take.format.extension}`;
                    if (await exportFile(name, take.blob, take.blob.type)) notify(`Downloaded ${name}`);
                  })
                }
              >
                <Icon name="download" /> Download {take.format.label}
              </button>
              <button type="button" className="btn" onClick={() => setTake(null)}>
                Discard
              </button>
            </div>
          </section>
        )}

        <section>
          <h2>Moves</h2>
          <Branches tab={tab} />
          <div className="reel-tree">
            <MoveTree tree={tab.file.tree} currentId={tab.currentId} onSelect={goTo} />
          </div>
          <div className="nav-buttons">
            {step("start", "Start")}
            {step("previous", "Previous move")}
            {step("next", "Next move")}
            {step("end", "End of line")}
            <button type="button" className="btn btn-icon" aria-label="Flip board" title="Flip board (F)" onClick={flipBoard}>
              <Icon name="flip" />
            </button>
          </div>
          <div className="swatches" role="group" aria-label="Arrow colour">
            {DRAW_COLORS.map((color) => (
              <DrawSwatch key={color.value} {...color} />
            ))}
            <button type="button" className="link" onClick={clearScratch}>
              Clear arrows
            </button>
          </div>
          <p className="reel-note">
            Only the phone picture is recorded, so click any move above, sidelines included. Left and right arrow keys step
            through a line, and number keys pick a branch. Drag on the board to draw, C clears, F flips.
          </p>
        </section>

        <section>
          <h2>Video</h2>
          <div className="segments" role="radiogroup" aria-label="File type">
            {formats.map((option) => (
              <label key={option.extension}>
                <input type="radio" name="format" disabled={busy} checked={format === option} onChange={() => setFormat(option)} />
                <span>{option.label}</span>
              </label>
            ))}
          </div>
          <p className="reel-note">
            {formats.some((f) => f.extension === "mp4")
              ? "Instagram accepts MP4 but not WebM."
              : "Instagram does not accept WebM. Convert the take to MP4 before uploading it."}
          </p>
          <label className="toggle">
            <input type="checkbox" checked={guides} onChange={(e) => setGuides(e.target.checked)} />
            Show roughly what Instagram covers
          </label>
          <p className="reel-note">Keep this window in front while recording. Browsers pause hidden windows.</p>
        </section>

        <details>
          <summary>Microphone ({audio.active ? (audio.muted ? "muted" : "on") : "off"})</summary>
          <div className="reel-mic">
          {audio.devices.length || audio.active ? (
            <div className="mic-row">
              <select aria-label="Microphone" value={audio.active ?? ""} onChange={(e) => attempt(() => audio.use(e.target.value || null))}>
                <option value="">Off</option>
                {audio.devices.map((device, i) => (
                  <option key={device.deviceId} value={device.deviceId}>
                    {device.label || `Microphone ${i + 1}`}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn btn-icon"
                aria-pressed={audio.muted}
                aria-label={audio.muted ? "Unmute microphone" : "Mute microphone"}
                title={audio.muted ? "Unmute microphone" : "Mute microphone"}
                disabled={!audio.active}
                onClick={audio.toggleMute}
              >
                <Icon name={audio.muted ? "micOff" : "mic"} />
              </button>
            </div>
          ) : (
            <button type="button" className="btn" onClick={() => attempt(() => audio.use("default"))}>
              <Icon name="mic" /> Turn on microphone
            </button>
          )}
          <Meter mix={audio.mix} />
          </div>
        </details>
      </aside>
    </div>
  );
}

/** The replies recorded here. More than one means the study branches, and any of them can be shown. */
function Branches({ tab }: { tab: Tab }) {
  const { tree } = tab.file;
  const replies = tree.nodes[tab.currentId]!.childrenIds;
  if (!replies.length) return <p className="reel-note">End of this line. Pick another move below to jump there.</p>;
  return (
    <div className="branches" role="group" aria-label="Next move">
      {replies.map((id, i) => (
        <button key={id} type="button" className="btn" onClick={() => goTo(id)}>
          {replies.length > 1 && i < 9 && <kbd>{i + 1}</kbd>}
          {moveLabel(tree.nodes[id]!)}
        </button>
      ))}
    </div>
  );
}

function DrawSwatch({ name, value }: { name: string; value: string }) {
  const current = useSettings((s) => s.drawColor);
  const set = useSettings((s) => s.set);
  return (
    <button type="button" aria-label={name} title={name} aria-pressed={current === value} style={{ background: value }} onClick={() => set({ drawColor: value })} />
  );
}

function Elapsed({ since }: { since: number }) {
  const [now, setNow] = useState(performance.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(performance.now()), 250);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.floor((now - since) / 1000));
  return <time>{`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`}</time>;
}

function Meter({ mix }: { mix: { current: AudioMix | null } }) {
  const bar = useRef<HTMLElement>(null);
  useEffect(() => {
    let frame = requestAnimationFrame(function tick() {
      frame = requestAnimationFrame(tick);
      const level = mix.current?.level() ?? 0;
      if (bar.current) {
        bar.current.style.clipPath = `inset(0 ${(1 - level) * 100}% 0 0)`;
        bar.current.parentElement!.setAttribute("aria-valuenow", String(Math.round(level * 100)));
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [mix]);
  return (
    <div className="meter" role="meter" aria-label="Input level" aria-valuemin={0} aria-valuemax={100}>
      <i ref={bar} />
    </div>
  );
}

const MIC_KEY = "copen:microphone";

function micError(error: unknown): Error {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError") return new Error("Microphone access is blocked. Allow it in the browser or system settings, then try again.");
  if (name === "NotFoundError" || name === "OverconstrainedError") return new Error("That microphone is not connected.");
  if (name === "NotReadableError") return new Error("Another app is using that microphone.");
  return error instanceof TypeError ? new Error("This window has no access to microphones.") : (error as Error);
}

function useMicrophone() {
  const mix = useRef<AudioMix | null>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const refresh = async () => setDevices((await listMicrophones()).filter((d) => d.label));

  const use = async (id: string | null) => {
    try {
      const used = await mix.current!.use(id);
      if (!mix.current) return;
      setActive(used);
      if (used) localStorage.setItem(MIC_KEY, used);
      else localStorage.removeItem(MIC_KEY);
    } catch (error) {
      throw micError(error);
    }
    await refresh();
  };

  useEffect(() => {
    const created = new AudioMix();
    mix.current = created;
    void (async () => {
      const known = (await listMicrophones()).filter((d) => d.label);
      if (mix.current !== created) return;
      setDevices(known);
      // Labels are only visible once access was granted, so this never causes a surprise prompt.
      const last = localStorage.getItem(MIC_KEY);
      if (known.some((d) => d.deviceId === last)) await use(last).catch(() => undefined);
    })();
    const onChange = () => void refresh();
    navigator.mediaDevices?.addEventListener("devicechange", onChange);
    return () => {
      navigator.mediaDevices?.removeEventListener("devicechange", onChange);
      created.dispose();
      mix.current = null;
    };
  }, []);

  return {
    mix,
    devices,
    active,
    muted,
    use,
    toggleMute: () => {
      mix.current?.setMuted(!muted);
      setMuted(!muted);
    },
  };
}
