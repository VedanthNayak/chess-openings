import type { Arrow, Highlight } from "@opening-studio/copen-format";

export interface Drawing {
  arrows: Arrow[];
  highlights: Highlight[];
}

export const EMPTY_DRAWING: Drawing = { arrows: [], highlights: [] };

/** Adds a mark. The same mark in the same colour is removed; in another colour it is recoloured. */
export function toggleMark(drawing: Drawing, from: string, to: string, color: string): Drawing {
  if (from === to) {
    const old = drawing.highlights.find((h) => h.square === from);
    const rest = drawing.highlights.filter((h) => h !== old);
    return { ...drawing, highlights: old?.color === color ? rest : [...rest, { square: from, color }] };
  }
  const old = drawing.arrows.find((a) => a.from === from && a.to === to);
  const rest = drawing.arrows.filter((a) => a !== old);
  return { ...drawing, arrows: old?.color === color ? rest : [...rest, { from, to, color }] };
}
