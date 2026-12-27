import { Icon, SideChip, Splitter } from "@opening-studio/chess-ui";
import { KEY_IDEA_TAGS, type CopenFile, type KeyIdeaTag, type ManifestEntry } from "@opening-studio/copen-format";
import { openCopen } from "@opening-studio/copen-format/chess";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  connectLibrary,
  copyFolder,
  createFolder,
  deleteFile,
  deleteFolder,
  duplicateFile,
  openPublished,
  renameFile,
  renameFolder,
} from "../actions";
import { browserLibrary, canConnectFolder, disconnectFolder, moveFromBrowser, stripExtension } from "../lib/library";
import { desktop } from "../lib/platform";
import { search, type SearchHit, type SearchSource } from "../lib/search";
import { activateTab, goTo, openFromLibrary, refreshLibrary, setLibrary, useActiveTab, useApp } from "../state";
import { attempt, Menu, notify } from "./dialogs";

export function LibraryPane(props: { reconnect: (() => void) | null; onResize: (width: number | null) => void }) {
  const { reconnect, onResize } = props;
  const panel = useRef<HTMLElement>(null);
  const [query, setQuery] = useState("");
  const [tag, setTag] = useState<KeyIdeaTag | null>(null);
  const searching = query.trim() !== "" || tag !== null;

  return (
    <aside className="library" ref={panel}>
      <Splitter target={panel} axis="x" min={190} max={() => window.innerWidth * 0.35} label="Resize the library" onResize={onResize} />
      <div className="search">
        <Icon name="search" size={16} />
        <input
          id="library-search"
          type="search"
          value={query}
          placeholder="Search notes and tags"
          aria-label="Search notes and tags"
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      <div className="search-tags" role="group" aria-label="Filter by Key Idea">
        {KEY_IDEA_TAGS.map((name) => (
          <button key={name} type="button" className="tag" aria-pressed={tag === name} onClick={() => setTag(tag === name ? null : name)}>
            {name}
          </button>
        ))}
      </div>
      {searching ? <SearchResults query={query} tag={tag} /> : <FolderTree reconnect={reconnect} />}
    </aside>
  );
}

/** Browser storage is easy to lose and cannot be published, so the way out of it is always in view. */
function ConnectFolder() {
  if (!canConnectFolder) {
    return (
      <p className="library-note">
        This browser cannot save into a folder, so studies stay inside it. Use Chrome or Edge to connect your Openings folder,
        or choose Export and move the file there yourself.
      </p>
    );
  }
  return (
    <div className="library-note">
      <button type="button" className="btn" onClick={() => attempt(connectLibrary)}>
        <Icon name="folder" size={16} /> Connect a folder
      </button>
      <p>Choose the project's Openings folder, so that saved studies appear on your website.</p>
    </div>
  );
}

/** Studies saved before Studio could write to Openings/ are still in the browser. This brings them along. */
function LeftInBrowser() {
  const library = useApp((s) => s.library);
  const folders = useApp((s) => s.folders);
  const [count, setCount] = useState(0);
  useEffect(() => {
    void browserLibrary()
      .list()
      .then((found) => setCount(found.reduce((n, f) => n + f.files.length, 0)));
  }, [folders]);
  if (!count) return null;
  return (
    <div className="library-note">
      <button
        type="button"
        className="btn btn-primary"
        onClick={() =>
          attempt(async () => {
            try {
              const moved = await moveFromBrowser(library!);
              notify(`Moved ${moved} ${moved === 1 ? "study" : "studies"} to your Openings folder`);
            } finally {
              await refreshLibrary();
            }
          })
        }
      >
        Move {count} {count === 1 ? "study" : "studies"} here
      </button>
      <p>You saved {count === 1 ? "this" : "these"} earlier, inside the browser. Moving puts {count === 1 ? "it" : "them"} in your Openings folder and on your website.</p>
    </div>
  );
}

function FolderTree({ reconnect }: { reconnect: (() => void) | null }) {
  const library = useApp((s) => s.library);
  const folders = useApp((s) => s.folders);
  const activePath = useActiveTab()?.location?.path;
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());

  // Files can also change outside the app, for example after a git pull.
  useEffect(() => {
    const refresh = () => void refreshLibrary().catch(() => undefined);
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, []);

  if (!library) {
    return (
      <div className="library-empty">
        <p>{desktop ? "Choose the Openings folder this app should work in." : "Loading your library."}</p>
        {desktop && (
          <button type="button" className="btn btn-primary" onClick={() => attempt(connectLibrary)}>
            Choose folder
          </button>
        )}
      </div>
    );
  }
  const toggle = (name: string) =>
    setClosed((old) => {
      const next = new Set(old);
      if (!next.delete(name)) next.add(name);
      return next;
    });

  return (
    <>
      <header className="library-head">
        <h2 title={library.kind === "browser" ? "Saved in this browser only" : library.label}>{library.label}</h2>
        <button type="button" className="btn btn-quiet btn-icon" aria-label="New folder" title="New folder" onClick={() => attempt(createFolder)}>
          <Icon name="plus" />
        </button>
        {(desktop || (canConnectFolder && library.kind !== "project")) && (
          <Menu
            label="Library location"
            className="btn btn-quiet btn-icon"
            items={[
              { label: library.kind === "browser" ? "Connect a folder" : "Change folder", onSelect: () => attempt(connectLibrary) },
              ...(library.kind === "folder"
                ? [{ label: "Use browser storage", onSelect: () => attempt(async () => setLibrary(await disconnectFolder())) }]
                : []),
            ]}
          >
            <Icon name="more" />
          </Menu>
        )}
      </header>
      {reconnect && (
        <button type="button" className="btn library-reconnect" onClick={reconnect}>
          <Icon name="folder" size={16} /> Reconnect your folder
        </button>
      )}
      {library.kind === "browser" && !reconnect && <ConnectFolder />}
      {library.kind === "project" && <LeftInBrowser />}
      <div className="folders">
        {folders.length === 0 && (
          <p className="library-hint">
            No openings here yet. Saving a study creates its folder.
          </p>
        )}
        {folders.map((folder) => (
          <section key={folder.name} className="folder">
            <div className="folder-row">
              <button type="button" aria-expanded={!closed.has(folder.name)} onClick={() => toggle(folder.name)}>
                <Icon name="folder" size={16} />
                <span>{folder.name}</span>
              </button>
              <Menu
                label={`Actions for ${folder.name}`}
                className="row-menu"
                items={[
                  { label: "Rename", onSelect: () => attempt(() => renameFolder(folder.name)) },
                  { label: "Duplicate", onSelect: () => attempt(() => copyFolder(folder.name)) },
                  { label: "Delete", danger: true, onSelect: () => attempt(() => deleteFolder(folder.name, folder.files.length)) },
                ]}
              >
                <Icon name="more" size={16} />
              </Menu>
            </div>
            {!closed.has(folder.name) && (
              <ul>
                {folder.files.map((file) => (
                  <li key={file.path} data-active={file.path === activePath || undefined}>
                    <button type="button" onClick={() => attempt(() => openFromLibrary(file.path))}>
                      {stripExtension(file.name)}
                    </button>
                    <Menu
                      label={`Actions for ${file.name}`}
                      className="row-menu"
                      items={[
                        { label: "Rename", onSelect: () => attempt(() => renameFile(file.path)) },
                        { label: "Duplicate", onSelect: () => attempt(() => duplicateFile(file.path)) },
                        { label: "Delete", danger: true, onSelect: () => attempt(() => deleteFile(file.path)) },
                      ]}
                    >
                      <Icon name="more" size={16} />
                    </Menu>
                  </li>
                ))}
                {folder.files.length === 0 && <li className="folder-empty">Empty</li>}
              </ul>
            )}
          </section>
        ))}
        {library.kind === "browser" && <Published />}
      </div>
    </>
  );
}

/** Files from the repository's Openings/, as listed by `pnpm sync:openings`. Opened as copies. */
function Published() {
  const [entries, setEntries] = useState<ManifestEntry[]>([]);
  useEffect(() => {
    fetch("./openings-index.json")
      .then((r) => (r.ok ? r.json() : []))
      .then(setEntries, () => undefined);
  }, []);
  if (!entries.length) return null;
  return (
    <section className="folder">
      <h3 className="published-head">In the repository</h3>
      <ul>
        {entries.map((entry) => (
          <li key={entry.path}>
            <button
              type="button"
              title={`Opens a copy of ${entry.path}`}
              onClick={() => attempt(() => openPublished(`./${entry.file.split("/").map(encodeURIComponent).join("/")}?v=${entry.hash}`))}
            >
              {entry.title || entry.path}
            </button>
            <SideChip side={entry.side} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Reads every library file once per visit to search, then answers from memory. */
function useSearchSources(): { sources: SearchSource[]; loading: boolean } {
  const library = useApp((s) => s.library);
  const folders = useApp((s) => s.folders);
  const tabs = useApp((s) => s.tabs);
  const [disk, setDisk] = useState<Map<string, CopenFile> | null>(null);

  useEffect(() => {
    let current = true;
    void (async () => {
      const files = new Map<string, CopenFile>();
      for (const { path } of folders.flatMap((f) => f.files)) {
        // A damaged file should not break search. Opening it explains what is wrong.
        const file = await library!.read(path).then(openCopen).catch(() => null);
        if (!current) return;
        if (file) files.set(path, file);
      }
      setDisk(files);
    })();
    return () => {
      current = false;
    };
  }, [library, folders]);

  return useMemo(() => {
    const open = new Set(tabs.map((t) => t.location?.kind === "library" && t.location.path));
    return {
      loading: disk === null,
      sources: [
        // Open studies are searched as they are now, unsaved edits included.
        ...tabs.map((t) => ({ key: `tab:${t.id}`, file: t.file })),
        ...[...(disk ?? [])].filter(([path]) => !open.has(path)).map(([path, file]) => ({ key: `file:${path}`, file })),
      ],
    };
  }, [disk, tabs]);
}

function SearchResults({ query, tag }: { query: string; tag: KeyIdeaTag | null }) {
  const { sources, loading } = useSearchSources();
  const hits = useMemo(() => search(sources, query, tag), [sources, query, tag]);

  const open = (hit: SearchHit) =>
    attempt(async () => {
      const id = hit.key.slice(hit.key.indexOf(":") + 1);
      if (hit.key.startsWith("tab:")) {
        activateTab(id);
        goTo(hit.nodeId);
      } else await openFromLibrary(id, hit.nodeId);
    });

  return (
    <div className="hits" aria-live="polite">
      {!hits.length && <p className="library-hint">{loading ? "Reading your files." : "Nothing matches. Search covers notes, tags and study titles."}</p>}
      {hits.map((hit) => (
        <button key={`${hit.key}/${hit.nodeId}`} type="button" className="hit" onClick={() => open(hit)}>
          <strong>
            {hit.label} <span>{hit.title}</span>
          </strong>
          {hit.snippet && <p>{hit.snippet}</p>}
          {hit.tags.length > 0 && <em>{hit.tags.join(", ")}</em>}
        </button>
      ))}
    </div>
  );
}
