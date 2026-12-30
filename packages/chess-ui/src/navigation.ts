import { lineFrom, type CopenTree } from "@opening-studio/copen-format";
import { tryMove } from "@opening-studio/copen-format/chess";
import { useEffect, useRef } from "react";

export type NavStep = "next" | "previous" | "start" | "end" | "siblingUp" | "siblingDown";

/** Where a navigation step lands. Returns the same id when there is nowhere to go. */
export function navigate(tree: CopenTree, id: string, step: NavStep): string {
  const node = tree.nodes[id];
  if (!node) return tree.rootId;
  switch (step) {
    case "next":
      return node.childrenIds[0] ?? id;
    case "previous":
      return node.parentId ?? id;
    case "start":
      return tree.rootId;
    case "end":
      return lineFrom(tree, id).at(-1)!.id;
    default: {
      const siblings = node.parentId ? tree.nodes[node.parentId]!.childrenIds : [id];
      return siblings[siblings.indexOf(id) + (step === "siblingUp" ? -1 : 1)] ?? id;
    }
  }
}

export const NAV_KEYS: Record<string, NavStep> = {
  ArrowLeft: "previous",
  ArrowRight: "next",
  ArrowUp: "siblingUp",
  ArrowDown: "siblingDown",
  Home: "start",
  End: "end",
};

const typing = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || target.matches("textarea, select, input:not([type=checkbox]):not([type=button])"));

/**
 * Page-wide keys. Skipped while typing or while a dialog is open. Return true from the handler
 * to mark the key as used.
 */
export function useHotkeys(handler: (event: KeyboardEvent) => boolean | void): void {
  const latest = useRef(handler);
  latest.current = handler;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const command = event.ctrlKey || event.metaKey;
      if (document.querySelector("dialog[open]")) return;
      if (typing(event.target) && !command) return;
      if (latest.current(event)) event.preventDefault();
    };
    // After a mouse click on a menu or option the arrow keys go back to the board. People who
    // reached it with the keyboard keep their focus.
    let pointer = false;
    const onPointer = () => (pointer = true);
    const onKeyFirst = () => (pointer = false);
    const onChange = ({ target }: Event) => {
      if (pointer && target instanceof HTMLElement && target.matches("select, input[type=radio], input[type=checkbox]")) target.blur();
    };
    window.addEventListener("pointerdown", onPointer, true);
    window.addEventListener("keydown", onKeyFirst, true);
    window.addEventListener("change", onChange);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onPointer, true);
      window.removeEventListener("keydown", onKeyFirst, true);
      window.removeEventListener("change", onChange);
      window.removeEventListener("keydown", onKey);
    };
  }, []);
}

/** Squares of the move that led to a node. */
export function lastMoveOf(tree: CopenTree, id: string): { from: string; to: string } | null {
  const node = tree.nodes[id];
  const parent = node?.parentId ? tree.nodes[node.parentId] : undefined;
  if (!node || !parent) return null;
  const move = tryMove(parent.fen, node.san);
  return move && { from: move.from, to: move.to };
}
