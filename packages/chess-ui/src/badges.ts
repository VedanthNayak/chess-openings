import type { Badge } from "@opening-studio/copen-format";

const bang = (x: number) =>
  `<path d="M${x - 1.3} 4.3h2.6l-.45 7.2h-1.7z" fill="#fff"/><circle cx="${x}" cy="14.4" r="1.45" fill="#fff"/>`;
const query = (x: number) =>
  `<path d="M${x - 2.4} 7.1a2.45 2.45 0 1 1 3.7 2.1c-.95.6-1.3 1.05-1.3 2.3" fill="none" stroke="#fff" stroke-width="1.9"/><circle cx="${x}" cy="14.4" r="1.35" fill="#fff"/>`;

interface BadgeInfo {
  label: string;
  color: string;
  glyph: string;
}

export const BADGE_INFO: Record<Badge, BadgeInfo> = {
  book: {
    label: "Book",
    color: "#a88865",
    glyph: `<path d="M9.3 6.4C8.2 5.6 6.6 5.3 4.8 5.4v8.2c1.8-.1 3.4.2 4.5 1zM10.7 6.4c1.1-.8 2.7-1.1 4.5-1v8.2c-1.8-.1-3.4.2-4.5 1z" fill="#fff"/>`,
  },
  brilliant: { label: "Brilliant", color: "#1baca6", glyph: bang(7.5) + bang(12.5) },
  great: { label: "Great", color: "#5c8bb0", glyph: bang(10) },
  best: {
    label: "Best",
    color: "#81b64c",
    glyph: `<path d="m10 3.8 1.9 4 4.4.5-3.3 3 .9 4.3L10 13.4l-3.9 2.2.9-4.3-3.3-3 4.4-.5z" fill="#fff"/>`,
  },
  good: {
    label: "Good",
    color: "#77915f",
    glyph: `<path d="m5.6 10.4 3 3 5.9-6.5" fill="none" stroke="#fff" stroke-width="2.3"/>`,
  },
  inaccuracy: { label: "Inaccuracy", color: "#e0a526", glyph: query(7) + bang(13.2) },
  mistake: { label: "Mistake", color: "#e58f2a", glyph: query(10) },
  blunder: { label: "Blunder", color: "#d9382c", glyph: query(6.9) + query(13.1) },
};

export const BADGE_IMAGES = Object.fromEntries(
  Object.entries(BADGE_INFO).map(([badge, { color, glyph }]) => [
    badge,
    `data:image/svg+xml,${encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" width="80" height="80"><circle cx="10" cy="10" r="10" fill="${color}"/>${glyph}</svg>`,
    )}`,
  ]),
) as Record<Badge, string>;
