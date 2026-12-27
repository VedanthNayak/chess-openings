import { useState, type KeyboardEvent, type PointerEvent, type RefObject } from "react";

/** A panel size in pixels that is remembered between visits. Null means the default layout. */
export function usePanelSize(name: string): [number | null, (size: number | null) => void] {
  const key = `copen:size:${name}`;
  const [size, setSize] = useState<number | null>(() => Number(localStorage.getItem(key)) || null);
  const save = (next: number | null) => {
    setSize(next);
    if (next === null) localStorage.removeItem(key);
    else localStorage.setItem(key, String(Math.round(next)));
  };
  return [size, save];
}

/** A bar that is dragged to resize `target`. Arrow keys work too, and a double-click restores the default. */
export function Splitter(props: {
  target: RefObject<HTMLElement | null>;
  axis: "x" | "y";
  /** Set when the target lies to the right of or below the bar. */
  after?: boolean;
  min: number;
  max: () => number;
  label: string;
  onResize: (size: number | null) => void;
}) {
  const [start, setStart] = useState<{ at: number; size: number } | null>(null);
  const horizontal = props.axis === "x";
  const direction = props.after ? -1 : 1;
  const measure = () => {
    const box = props.target.current!.getBoundingClientRect();
    return horizontal ? box.width : box.height;
  };
  const position = (event: PointerEvent) => (horizontal ? event.clientX : event.clientY);
  const resize = (size: number) => props.onResize(Math.max(props.min, Math.min(props.max(), size)));

  const onKeyDown = (event: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1, ArrowDown: 1 }[event.key];
    if (!step || horizontal !== /Left|Right/.test(event.key)) return;
    // The page also listens for arrows, to step through moves.
    event.preventDefault();
    event.stopPropagation();
    resize(measure() + step * direction * 24);
  };

  return (
    <div
      className="splitter"
      data-axis={props.axis}
      data-active={start ? true : undefined}
      role="separator"
      tabIndex={0}
      aria-orientation={horizontal ? "vertical" : "horizontal"}
      aria-label={props.label}
      title="Drag to resize. Double-click to reset."
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        setStart({ at: position(event), size: measure() });
      }}
      onPointerMove={(event) => start && resize(start.size + (position(event) - start.at) * direction)}
      onPointerUp={() => setStart(null)}
      onPointerCancel={() => setStart(null)}
      onDoubleClick={() => props.onResize(null)}
      onKeyDown={onKeyDown}
    />
  );
}
