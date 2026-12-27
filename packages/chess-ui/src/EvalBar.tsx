import type { Side } from "@opening-studio/copen-format";
import type { EvalView } from "./evaluation";

export function EvalBar({ view, orientation }: { view: EvalView; orientation: Side }) {
  const whiteAhead = view.white >= 50;
  // The number sits at the end that belongs to the side that is ahead.
  const atBottom = whiteAhead === (orientation === "w");
  return (
    <div
      className="eval-bar"
      data-known={view.known || undefined}
      role="img"
      aria-label={view.known ? `Evaluation ${view.text}, ${whiteAhead ? "White" : "Black"}` : "No evaluation yet"}
    >
      <i style={{ height: `${view.white}%`, [orientation === "w" ? "bottom" : "top"]: 0 }} />
      <span data-on={whiteAhead ? "white" : "black"} style={atBottom ? { bottom: 5 } : { top: 5 }}>
        {view.text}
      </span>
    </div>
  );
}
