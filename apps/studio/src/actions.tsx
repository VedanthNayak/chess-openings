/** What the toolbar, menus and shortcuts do. Dialogs and storage meet here. */
import { invoke } from "@tauri-apps/api/core";
import { COPEN_MIME, createCopen, encodeCopen, pruneSounds, truncateToPlies, type CopenFile } from "@opening-studio/copen-format";
import { openCopen } from "@opening-studio/copen-format/chess";
import {
  chooseLibrary,
  duplicateFolder,
  fileSlug,
  freePath,
  nameProblem,
  splitPath,
  stripExtension,
} from "./lib/library";
import { exportPgn, importPgn } from "./lib/pgn";
import { desktop, exportFile, pickFiles, readDiskFile, type PickedFile } from "./lib/platform";
import {
  activeTab,
  closeTab,
  detach,
  editMeta,
  isDirty,
  openPicked,
  openTab,
  refreshLibrary,
  relocate,
  setLibrary,
  tabTitle,
  useApp,
  useSettings,
  writeTab,
  type Tab,
} from "./state";
import { confirmDialog, notify, openDialog, promptDialog } from "./ui/dialogs";
import { DetailsDialog, PositionDialog, SaveAsDialog, type DetailsResult } from "./ui/forms";

// ---------------------------------------------------------------- studies

export async function newStudy(fen?: string): Promise<void> {
  const settings = useSettings.getState();
  const draft = createCopen({ author: settings.author }, fen);
  const details = await openDialog<DetailsResult>((close) => (
    <DetailsDialog title="New study" action="Create study" isNew initial={draft.meta} close={close} />
  ));
  if (!details) return;
  settings.set({ author: details.author });
  openTab({ ...draft, meta: { ...draft.meta, ...details } });
}

export async function editDetails(): Promise<void> {
  const tab = activeTab();
  if (!tab) return;
  const details = await openDialog<DetailsResult>((close) => (
    <DetailsDialog title="Study details" action="Apply" initial={tab.file.meta} close={close} />
  ));
  if (details && JSON.stringify({ ...tab.file.meta, ...details }) !== JSON.stringify(tab.file.meta)) editMeta(details);
}

export async function setUpPosition(): Promise<void> {
  const tab = activeTab();
  const fen = await openDialog<string>((close) => (
    <PositionDialog
      initial={tab ? tab.file.tree.nodes[tab.currentId]!.fen : createCopen().tree.nodes.root!.fen}
      orientation={tab?.orientation ?? "w"}
      theme={useSettings.getState().theme}
      close={close}
    />
  ));
  if (fen) await newStudy(fen);
}

export function openPickedFiles(files: PickedFile[]): void {
  for (const file of files) {
    try {
      if (/\.pgn$/i.test(file.name)) openPgn(new TextDecoder().decode(file.bytes));
      else openPicked(file);
    } catch (error) {
      notify(`${file.name}: ${error instanceof Error ? error.message : error}`, true);
    }
  }
}
export const openFiles = async () => openPickedFiles(await pickFiles("Opening study", ["copen"]));
export const importPgnFiles = async () => openPickedFiles(await pickFiles("PGN", ["pgn"]));

function openPgn(text: string): void {
  const studies = importPgn(text);
  studies.forEach((file) => openTab(file));
  notify(studies.length === 1 ? "PGN imported as a new study" : `PGN imported as ${studies.length} studies`);
}

// ---------------------------------------------------------------- saving

export async function save(tab: Tab | null = activeTab()): Promise<boolean> {
  if (!tab) return false;
  if (!tab.location) return saveAs(tab);
  await writeTab(tab.id, tab.location);
  notify("Saved");
  return true;
}

export async function saveAs(tab: Tab | null = activeTab()): Promise<boolean> {
  if (!tab) return false;
  const { library, folders } = useApp.getState();
  if (!library) {
    const { save: pickPath } = await import("@tauri-apps/plugin-dialog");
    const path = await pickPath({
      defaultPath: `${fileSlug(tab.file.meta.line || tab.file.meta.title)}.copen`,
      filters: [{ name: "Opening study", extensions: ["copen"] }],
    });
    if (!path) return false;
    await writeTab(tab.id, { kind: "disk", path });
  } else {
    const target = await openDialog<{ folder: string; name: string }>((close) => (
      <SaveAsDialog
        folders={folders}
        meta={tab.file.meta}
        path={tab.location?.kind === "library" ? tab.location.path : null}
        close={close}
      />
    ));
    if (!target) return false;
    const path = `${target.folder}/${target.name}`;
    const isSelf = tab.location?.kind === "library" && tab.location.path === path;
    if (!isSelf && (await library.exists(path))) {
      const replace = await confirmDialog({
        title: "Replace this file?",
        body: `${path} already exists. Its contents will be lost.`,
        action: "Replace",
        danger: true,
      });
      if (!replace) return false;
      detach(path);
    }
    await writeTab(tab.id, { kind: "library", path });
  }
  notify("Saved");
  return true;
}

/** Closes a tab after offering to save it. Returns false when the user backs out. */
export async function requestClose(id: string): Promise<boolean> {
  const tab = useApp.getState().tabs.find((t) => t.id === id);
  if (tab && isDirty(tab)) {
    const discard = await confirmDialog({
      title: "Close without saving?",
      body: `${tabTitle(tab)} has unsaved changes that will be lost.`,
      action: "Close without saving",
      danger: true,
    });
    if (!discard) return false;
  }
  closeTab(id);
  return true;
}

const exportName = (file: CopenFile) => fileSlug([file.meta.opening, file.meta.line].join(" ").trim() || file.meta.title);

export async function exportStudy(kind: "copen" | "preview" | "pgn"): Promise<void> {
  const file = activeTab()?.file;
  if (!file) return;
  const name = exportName(file);
  const done =
    kind === "pgn"
      ? await exportFile(`${name}.pgn`, new TextEncoder().encode(exportPgn(file)), "application/x-chess-pgn")
      : kind === "copen"
        ? await exportFile(`${name}.copen`, encodeCopen(pruneSounds(file)), COPEN_MIME)
        : await exportFile(
            `${name}.preview.copen`,
            encodeCopen(truncateToPlies(file, file.meta.previewPlies)),
            COPEN_MIME,
          );
  if (done) notify(kind === "preview" ? `Preview exported: first ${file.meta.previewPlies} half-moves` : "Exported");
}

// ---------------------------------------------------------------- library

export async function connectLibrary(): Promise<void> {
  const library = await chooseLibrary();
  if (library) await setLibrary(library);
}

const lib = () => useApp.getState().library!;
const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

const folderNameProblem = (current: string | null) => (name: string) =>
  nameProblem(name) ??
  (useApp.getState().folders.some((f) => sameName(f.name, name) && f.name !== current)
    ? "A folder with that name already exists."
    : null);

export async function createFolder(): Promise<void> {
  const name = await promptDialog({
    title: "New opening folder",
    label: "Folder name",
    initial: "",
    action: "Create folder",
    validate: folderNameProblem(null),
  });
  if (!name) return;
  await lib().createFolder(name);
  await refreshLibrary();
}

export async function renameFolder(from: string): Promise<void> {
  const to = await promptDialog({
    title: "Rename folder",
    label: "Folder name",
    initial: from,
    action: "Rename",
    validate: folderNameProblem(from),
  });
  if (!to || to === from) return;
  await lib().rename(from, to);
  relocate(from, to);
  await refreshLibrary();
}

export async function copyFolder(name: string): Promise<void> {
  const copy = await duplicateFolder(lib(), name);
  await refreshLibrary();
  notify(`Duplicated as ${copy}`);
}

export async function deleteFolder(name: string, count: number): Promise<void> {
  const sure = await confirmDialog({
    title: `Delete ${name}?`,
    body: count ? `The folder and its ${count} file${count === 1 ? "" : "s"} will be deleted. This cannot be undone.` : "The folder is empty.",
    action: "Delete folder",
    danger: true,
  });
  if (!sure) return;
  await lib().remove(name);
  detach(name);
  await refreshLibrary();
}

export async function renameFile(path: string): Promise<void> {
  const [folder, current] = splitPath(path);
  const siblings = useApp.getState().folders.find((f) => f.name === folder)?.files ?? [];
  const name = await promptDialog({
    title: "Rename file",
    label: "File name",
    initial: stripExtension(current),
    action: "Rename",
    validate: (value) =>
      nameProblem(value) ??
      (siblings.some((f) => sameName(f.name, `${stripExtension(value)}.copen`) && f.path !== path)
        ? "A file with that name already exists in this folder."
        : null),
  });
  const target = name && `${folder}/${stripExtension(name)}.copen`;
  if (!target || target === path) return;
  await lib().rename(path, target);
  relocate(path, target);
  await refreshLibrary();
}

export async function duplicateFile(path: string): Promise<void> {
  const [folder, name] = splitPath(path);
  const target = await freePath(lib(), folder, `${stripExtension(name)}_copy`);
  await lib().write(target, await lib().read(path));
  await refreshLibrary();
}

export async function deleteFile(path: string): Promise<void> {
  const sure = await confirmDialog({
    title: "Delete this file?",
    body: `${path} will be deleted. This cannot be undone.`,
    action: "Delete file",
    danger: true,
  });
  if (!sure) return;
  await lib().remove(path);
  detach(path);
  await refreshLibrary();
}

/** Opens a published file as an unsaved copy. Used in the browser, which cannot write to Openings/. */
export async function openPublished(url: string): Promise<void> {
  const response = await fetch(url);
  if (!response.ok) throw new Error("That file is no longer published. Run pnpm sync:openings.");
  openTab(openCopen(new Uint8Array(await response.arrayBuffer())));
}

// ---------------------------------------------------------------- desktop integration

/** Connects .copen double-clicks and the window's close button. Does nothing in a browser. */
export async function connectDesktop(): Promise<void> {
  if (!desktop) return;
  const [{ listen }, { getCurrentWindow }] = await Promise.all([
    import("@tauri-apps/api/event"),
    import("@tauri-apps/api/window"),
  ]);
  const drain = async () => {
    const paths = await invoke<string[]>("take_opened_files");
    openPickedFiles(await Promise.all(paths.map(readDiskFile)));
  };
  await listen("files-opened", () => void drain());
  await drain();
  await getCurrentWindow().onCloseRequested(async (event) => {
    const unsaved = useApp.getState().tabs.filter(isDirty);
    if (!unsaved.length) return;
    event.preventDefault();
    const quit = await confirmDialog({
      title: "Quit without saving?",
      body: `Unsaved changes in ${unsaved.map(tabTitle).join(", ")} will be lost.`,
      action: "Quit without saving",
      danger: true,
    });
    if (quit) await getCurrentWindow().destroy();
  });
}
