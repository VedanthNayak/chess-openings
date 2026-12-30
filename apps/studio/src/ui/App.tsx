import { Icon, Logo, NAV_KEYS, preloadSounds, navigate, useHotkeys, usePanelSize } from "@opening-studio/chess-ui";
import { useEffect, useState, type CSSProperties, type DragEvent } from "react";
import { connectDesktop, importPgnFiles, newStudy, openFiles, openPickedFiles, save, saveAs } from "../actions";
import { useEngine } from "../engine/useEngine";
import { restoreLibrary, type Library } from "../lib/library";
import { loadOwnSounds } from "../lib/own-sounds";
import { readBrowserFile } from "../lib/platform";
import { ReelMode } from "../reel/ReelMode";
import {
  activeTab,
  clearScratch,
  flipBoard,
  goTo,
  isDirty,
  redo,
  setLibrary,
  tabTitle,
  undo,
  useActiveTab,
  useApp,
} from "../state";
import { attempt, DialogHost, Notices, notify } from "./dialogs";
import { BoardStage } from "./BoardStage";
import { LibraryPane } from "./LibraryPane";
import { SidePanel } from "./SidePanel";
import { TabStrip, Toolbar } from "./Toolbar";

export function App() {
  const tab = useActiveTab();
  const [reel, setReel] = useState(false);
  const [reconnect, setReconnect] = useState<(() => Promise<Library | null>) | null>(null);
  const [libraryWidth, setLibraryWidth] = usePanelSize("studio-library");
  const [sideWidth, setSideWidth] = usePanelSize("studio-side");
  const sizes = {
    ...(libraryWidth && { "--library": `${libraryWidth}px` }),
    ...(sideWidth && { "--side": `${sideWidth}px` }),
  } as CSSProperties;
  useEngine();

  useEffect(() => {
    void attempt(async () => {
      const restored = await restoreLibrary((text) => notify(text, true));
      await setLibrary(restored.library);
      setReconnect(() => restored.reconnect);
    });
    void attempt(connectDesktop);
    void loadOwnSounds().then(preloadSounds);
    const warn = (event: BeforeUnloadEvent) => {
      if (useApp.getState().tabs.some(isDirty)) event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  useEffect(() => {
    document.title = tab ? `${isDirty(tab) ? "* " : ""}${tabTitle(tab)} - Opening Studio` : "Opening Studio";
  }, [tab]);

  useHotkeys((event) => {
    const key = event.key.toLowerCase();
    if (event.ctrlKey || event.metaKey) {
      if (reel) return false;
      const editing = event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement;
      if (key === "s") void attempt(() => (event.shiftKey ? saveAs() : save()));
      else if (key === "o") void attempt(openFiles);
      else if (key === "f") document.querySelector<HTMLInputElement>("#library-search")?.focus();
      // While typing, undo belongs to the text field.
      else if (key === "z" && !editing) (event.shiftKey ? redo : undo)();
      else if (key === "y" && !editing) redo();
      else return false;
      return true;
    }
    const current = activeTab();
    if (!current || event.altKey) return false;
    const step = NAV_KEYS[event.key];
    if (step) goTo(navigate(current.file.tree, current.currentId, step));
    else if (key === "f") flipBoard();
    else if (key === "c") clearScratch();
    else if (reel && /^[1-9]$/.test(key)) {
      const reply = current.file.tree.nodes[current.currentId]!.childrenIds[Number(key) - 1];
      if (reply) goTo(reply);
    } else return false;
    return true;
  });

  const onDrop = (event: DragEvent) => {
    if (!event.dataTransfer.files.length) return;
    event.preventDefault();
    const files = [...event.dataTransfer.files];
    void attempt(async () => openPickedFiles(await Promise.all(files.map(readBrowserFile))));
  };

  return (
    <>
      {reel && tab ? (
        <ReelMode tab={tab} onExit={() => setReel(false)} />
      ) : (
        <div
          className="workspace"
          style={sizes}
          onDragOver={(event) => event.dataTransfer.types.includes("Files") && event.preventDefault()}
          onDrop={onDrop}
        >
          <TabStrip />
          <Toolbar onReel={() => setReel(true)} />
          <LibraryPane
            onResize={setLibraryWidth}
            reconnect={
              reconnect &&
              (() =>
                attempt(async () => {
                  const library = await reconnect();
                  if (!library) return;
                  await setLibrary(library);
                  setReconnect(null);
                }))
            }
          />
          {tab ? (
            <>
              <BoardStage tab={tab} />
              <SidePanel tab={tab} key={tab.id} onResize={setSideWidth} />
            </>
          ) : (
            <Welcome />
          )}
        </div>
      )}
      <DialogHost />
      <Notices />
    </>
  );
}

function Welcome() {
  return (
    <main className="welcome">
      <Logo size={52} />
      <h1>Start with one line you want to know cold</h1>
      <p>
        Create a study and play the moves on the board, or bring in what you already have. Every legal move is allowed, so
        record the bad ones too.
      </p>
      <div className="welcome-actions">
        <button type="button" className="btn btn-primary" onClick={() => attempt(() => newStudy())}>
          <Icon name="plus" /> New study
        </button>
        <button type="button" className="btn" onClick={() => attempt(openFiles)}>
          Open .copen
        </button>
        <button type="button" className="btn" onClick={() => attempt(importPgnFiles)}>
          Import PGN
        </button>
      </div>
    </main>
  );
}
