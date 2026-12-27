import type { ChangelogEntry, Side } from "@opening-studio/copen-format";

const DATE = new Intl.DateTimeFormat("en", { day: "numeric", month: "short", year: "numeric" });
const DATE_UTC = new Intl.DateTimeFormat("en", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** Date-only strings are calendar days, so they must not shift with the reader's time zone. */
export function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return (iso.length === 10 ? DATE_UTC : DATE).format(date);
}

/** Opening and line, without whatever the title already says. */
export const studyLine = ({ title, opening, line }: { title: string; opening: string; line: string }) =>
  [opening, line].filter((part) => part && !title.includes(part)).join(", ");

export function Changelog({ entries, limit }: { entries: readonly ChangelogEntry[]; limit?: number }) {
  const newest = [...entries].sort((a, b) => Date.parse(b.date) - Date.parse(a.date)).slice(0, limit);
  return (
    <ul className="changelog">
      {newest.map((entry, i) => (
        <li key={i}>
          <time dateTime={entry.date}>{formatDate(entry.date)}</time>
          <span>{entry.summary}</span>
        </li>
      ))}
    </ul>
  );
}

export function SideChip({ side }: { side: Side }) {
  return (
    <span className="side-chip" data-side={side}>
      <i aria-hidden="true" />
      {side === "w" ? "For White" : "For Black"}
    </span>
  );
}

/** A pawn standing where two lines branch. */
export function Logo({ size = 24 }: { size?: number }) {
  return (
    <svg className="logo" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="7" fill="#81b64c" />
      <path d="M16 0h9a7 7 0 0 1 7 7v9H16zM0 16h16v16H7a7 7 0 0 1-7-7z" fill="#6a9c3b" />
      <path
        d="M16 6.2a4.3 4.3 0 0 0-2.9 7.5h-1.9v2.2h2.4c-.2 3.4-1.5 5.3-3.6 7.1v2.8h12v-2.8c-2.1-1.8-3.4-3.7-3.6-7.1h2.4v-2.2h-1.9A4.3 4.3 0 0 0 16 6.2z"
        fill="#fff"
      />
    </svg>
  );
}

export type IconName = keyof typeof ICONS;

const ICONS = {
  flip: "M7 4v14m0 0-3-3m3 3 3-3M17 20V6m0 0-3 3m3-3 3 3",
  start: "M7 5v14M18 6l-7 6 7 6z",
  previous: "M15 5l-7 7 7 7",
  next: "M9 5l7 7-7 7",
  end: "M17 5v14M6 6l7 6-7 6z",
  pencil: "M4 20l1-4L16 5l3 3L8 19zM14 7l3 3",
  close: "M6 6l12 12M18 6L6 18",
  folder: "M3 7a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z",
  file: "M6 3h8l4 4v14H6zM14 3v4h4",
  plus: "M12 5v14M5 12h14",
  more: "M12 5.5v.01M12 12v.01M12 18.5v.01",
  search: "M11 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM15.5 15.5L20 20",
  undo: "M8 5L4 9l4 4M4 9h10a5 5 0 0 1 0 10h-3",
  redo: "M16 5l4 4-4 4M20 9H10a5 5 0 0 0 0 10h3",
  save: "M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6",
  expand: "M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7",
  trash: "M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13",
  up: "M12 19V5M6 11l6-6 6 6",
  down: "M12 5v14M6 13l6 6 6-6",
  promote: "M6 20v-5a4 4 0 0 1 4-4h8M14 7l4 4-4 4M6 11V4",
  mic: "M12 4a2.5 2.5 0 0 0-2.5 2.5v5a2.5 2.5 0 0 0 5 0v-5A2.5 2.5 0 0 0 12 4zM6 11.5a6 6 0 0 0 12 0M12 17.5V21",
  micOff: "M4 4l16 16M9.5 9.5v2a2.5 2.5 0 0 0 4 2M14.5 11V6.5A2.5 2.5 0 0 0 9.9 5M6 11.5a6 6 0 0 0 9 5.2M12 17.5V21",
  download: "M12 4v11M7 11l5 5 5-5M5 20h14",
  sound: "M4 10v4h4l5 4V6L8 10zM16.5 9a4 4 0 0 1 0 6",
  phone: "M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11 18h2",
} as const;

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={name === "more" ? 3 : 2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={ICONS[name]} />
    </svg>
  );
}
