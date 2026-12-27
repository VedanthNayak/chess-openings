import { Board, Changelog, formatDate, Icon, Logo, SideChip, studyLine } from "@opening-studio/chess-ui";
import type { ManifestEntry, Side } from "@opening-studio/copen-format";
import { useEffect, useMemo, useState } from "react";

/** The combined site build puts the viewer next to the store. Set VITE_VIEWER_URL to host it elsewhere. */
const VIEWER_URL =
  import.meta.env.VITE_VIEWER_URL ?? (import.meta.env.DEV ? "http://localhost:5174/" : "./viewer/");
const LOG_PREVIEW = 2;

type Load = { state: "loading" } | { state: "failed" } | { state: "ready"; entries: ManifestEntry[] };

/** The hash changes with the file, so a swapped file is never served from an old cache. */
const fileUrl = (entry: ManifestEntry) =>
  `./${entry.file.split("/").map(encodeURIComponent).join("/")}?v=${entry.hash}`;

function viewerUrl(entry: ManifestEntry): string {
  const url = new URL(VIEWER_URL, document.baseURI);
  url.searchParams.set("src", new URL(fileUrl(entry), document.baseURI).href);
  return url.href;
}

export function App() {
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [side, setSide] = useState<Side | "all">("all");

  useEffect(() => {
    const refresh = () => {
      if (document.hidden) return;
      fetch("./openings-index.json", { cache: "no-cache" })
        .then((response) => {
          if (!response.ok) throw new Error(String(response.status));
          return response.json() as Promise<ManifestEntry[]>;
        })
        .then(
          (entries) => setLoad({ state: "ready", entries }),
          // A failed refresh must not hide a list that is already on screen.
          () => setLoad((old) => (old.state === "ready" ? old : { state: "failed" })),
        );
    };
    refresh();
    // Coming back to this tab, or using the browser's Back button, shows the latest files.
    const events = ["focus", "pageshow", "visibilitychange"] as const;
    for (const name of events) window.addEventListener(name, refresh);
    return () => events.forEach((name) => window.removeEventListener(name, refresh));
  }, []);

  const entries = load.state === "ready" ? load.entries : [];
  const newest = useMemo(
    () => [...entries].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)),
    [entries],
  );
  const shown = newest.filter((entry) => side === "all" || entry.side === side);
  const bothSides = new Set(entries.map((e) => e.side)).size > 1;

  return (
    <div className="store">
      <header className="intro">
        <span className="brand">
          <Logo size={30} /> Opening Studio
        </span>
        <h1>Chess openings to download, study and pass on</h1>
        <p>
          Each file is one line from a repertoire being built on the way from low-intermediate to National Master. Read it in
          your browser, or download it and send it to a friend.
        </p>
      </header>

      {bothSides && (
        <div className="filter" role="group" aria-label="Show openings for">
          {(["all", "w", "b"] as const).map((value) => (
            <button key={value} type="button" className="btn btn-quiet" aria-pressed={side === value} onClick={() => setSide(value)}>
              {{ all: "All", w: "White", b: "Black" }[value]}
            </button>
          ))}
        </div>
      )}

      <main>
        {load.state === "failed" && (
          <p className="empty" role="alert">
            The list of openings did not load. Check your connection and reload the page.
          </p>
        )}
        {load.state === "ready" && entries.length === 0 && (
          <div className="empty">
            <h2>The first opening is on its way</h2>
            <p>Files appear here as soon as they are published.</p>
          </div>
        )}
        {shown.map((entry) => (
          <Card key={entry.path} entry={entry} />
        ))}
      </main>
    </div>
  );
}

function Card({ entry }: { entry: ManifestEntry }) {
  const [allChanges, setAllChanges] = useState(false);
  const title = entry.title || "Untitled study";
  const line = studyLine(entry);
  const more = entry.changelog.length - LOG_PREVIEW;
  return (
    <article className="card">
      <a className="card-board" href={viewerUrl(entry)} tabIndex={-1} aria-hidden="true">
        <Board fen={entry.previewFen} orientation={entry.side} coordinates={false} />
      </a>
      <div className="card-body">
        <h2>{title}</h2>
        {line && <p className="card-line">{line}</p>}
        <dl>
          <div>
            <dt className="visually-hidden">Side</dt>
            <dd>
              <SideChip side={entry.side} />
            </dd>
          </div>
          <div>
            <dt>Stage</dt>
            <dd>{entry.stage.replaceAll("->", " → ")}</dd>
          </div>
          <div>
            <dt>Updated</dt>
            <dd>
              <time dateTime={entry.updatedAt}>{formatDate(entry.updatedAt)}</time>
            </dd>
          </div>
        </dl>
        {entry.changelog.length > 0 && (
          <div className="card-log">
            <Changelog entries={entry.changelog} limit={allChanges ? undefined : LOG_PREVIEW} />
            {more > 0 && (
              <button type="button" className="more" aria-expanded={allChanges} onClick={() => setAllChanges(!allChanges)}>
                {allChanges ? "Show fewer" : `Show ${more} earlier change${more === 1 ? "" : "s"}`}
              </button>
            )}
          </div>
        )}
        <div className="card-actions">
          <a className="btn btn-primary" href={viewerUrl(entry)}>
            Open in viewer
          </a>
          <a className="btn" href={fileUrl(entry)} download={entry.path.split("/").at(-1)} aria-label={`Download ${title}`}>
            <Icon name="download" /> Download .copen
          </a>
        </div>
      </div>
    </article>
  );
}
