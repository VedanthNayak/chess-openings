import { EMPTY_DRAWING, playArrival, stopEffect, toggleMark, type BoardThemeId, type Drawing, type Score } from "@opening-studio/chess-ui";
import { encodeCopen, pruneSounds, type CopenFile, type CopenMeta, type CopenNode, type OwnSound, type Side } from "@opening-studio/copen-format";
import { openCopen, tryMove, type Promotion } from "@opening-studio/copen-format/chess";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { EngineFacts } from "./engine/annotate";
import type { Library, LibraryFolder } from "./lib/library";
import { splitPath } from "./lib/library";
import { writeDiskFile, type PickedFile } from "./lib/platform";
import { addMove, newId, patchNode } from "./lib/tree-edit";

// ---------------------------------------------------------------- settings

export interface Settings {
  theme: BoardThemeId;
  coordinates: boolean;
  moveSounds: boolean;
  effects: boolean;
  engine: boolean;
  autoOrient: boolean;
  author: string;
  drawColor: string;
  drawTarget: "saved" | "scratch";
  noteView: "write" | "read";
}

export const useSettings = create<Settings & { set: (patch: Partial<Settings>) => void }>()(
  persist(
    (set) => ({
      theme: "green",
      coordinates: true,
      moveSounds: true,
      effects: true,
      engine: true,
      autoOrient: true,
      author: "",
      drawColor: "#f0a31c",
      drawTarget: "saved",
      noteView: "write",
      set: (patch) => set(patch),
    }),
    { name: "copen:settings" },
  ),
);

// ---------------------------------------------------------------- open studies

export type Location = { kind: "library" | "disk"; path: string };

interface Snapshot {
  file: CopenFile;
  currentId: string;
}

export interface Tab extends Snapshot {
  id: string;
  /** The file as last read or written. Edits never mutate, so identity tells whether it is dirty. */
  saved: CopenFile | null;
  location: Location | null;
  orientation: Side;
  scratch: Drawing;
  /** Saved, and not edited since. Engine results that arrive later belong to that save. */
  followSave: boolean;
  past: Snapshot[];
  future: Snapshot[];
}

interface AppState {
  tabs: Tab[];
  activeId: string | null;
  library: Library | null;
  folders: LibraryFolder[];
  drawMode: boolean;
  /** A Reel is being recorded, so the engine rests and leaves the processor to the video. */
  recording: boolean;
  /** Score of the search in progress. Shown while the engine works, never saved. */
  live: { nodeId: string; score: Score; depth: number } | null;
  engineStatus: "idle" | "thinking" | "failed";
}

export const useApp = create<AppState>()(() => ({
  tabs: [],
  activeId: null,
  library: null,
  folders: [],
  drawMode: false,
  recording: false,
  live: null,
  engineStatus: "idle",
}));

const HISTORY_LIMIT = 300;
const { getState: get, setState: set } = useApp;

export const isDirty = (tab: Tab) => tab.file !== tab.saved;
export const activeTab = (state: AppState = get()): Tab | null => state.tabs.find((t) => t.id === state.activeId) ?? null;
export const useActiveTab = () => useApp(activeTab);
export const tabTitle = (tab: Tab) => tab.file.meta.title || tab.file.meta.line || tab.file.meta.opening || "Untitled study";

export function updateTab(id: string, change: (tab: Tab) => Partial<Tab>): void {
  set((s) => ({ tabs: s.tabs.map((t) => (t.id === id ? { ...t, ...change(t) } : t)) }));
}
const updateActive = (change: (tab: Tab) => Partial<Tab>) => {
  const { activeId } = get();
  if (activeId) updateTab(activeId, change);
};

export function openTab(file: CopenFile, options: { location?: Location | null; saved?: boolean; nodeId?: string } = {}): string {
  const { location = null, saved = false, nodeId = file.tree.rootId } = options;
  const current = activeTab();
  const tab: Tab = {
    id: newId(),
    file,
    saved: saved ? file : null,
    location,
    currentId: nodeId,
    orientation: useSettings.getState().autoOrient ? file.meta.side : (current?.orientation ?? "w"),
    scratch: EMPTY_DRAWING,
    followSave: false,
    past: [],
    future: [],
  };
  set((s) => ({ tabs: [...s.tabs, tab], activeId: tab.id }));
  return tab.id;
}

export const activateTab = (id: string) => set({ activeId: id });

export function closeTab(id: string): void {
  set((s) => {
    const index = s.tabs.findIndex((t) => t.id === id);
    const tabs = s.tabs.filter((t) => t.id !== id);
    const activeId = s.activeId === id ? ((tabs[index] ?? tabs[index - 1])?.id ?? null) : s.activeId;
    return { tabs, activeId };
  });
}

const findByLocation = (location: Location) =>
  get().tabs.find((t) => t.location?.kind === location.kind && t.location.path === location.path);

/** Opens a library file, or shows its tab when it is already open. */
export async function openFromLibrary(path: string, nodeId?: string): Promise<void> {
  const location: Location = { kind: "library", path };
  const file = findByLocation(location) ? null : openCopen(await get().library!.read(path));
  const open = findByLocation(location);
  if (open) {
    activateTab(open.id);
    if (nodeId) goTo(nodeId);
  } else openTab(file!, { location, saved: true, nodeId });
}

export function openPicked(picked: PickedFile): void {
  const location: Location | null = picked.diskPath ? { kind: "disk", path: picked.diskPath } : null;
  const open = location && findByLocation(location);
  if (open) activateTab(open.id);
  else openTab(openCopen(picked.bytes), { location, saved: true });
}

// ---------------------------------------------------------------- editing

let coalescing: { key: string; at: number } | null = null;

/** Applies an undoable edit. Edits with the same `coalesce` key in quick succession undo together. */
export function edit(change: (tab: Tab) => { file: CopenFile; currentId?: string }, coalesce?: string): void {
  const tab = activeTab();
  if (!tab) return;
  const next = change(tab);
  const currentId = next.currentId ?? tab.currentId;
  if (next.file === tab.file) {
    if (currentId !== tab.currentId) goTo(currentId);
    return;
  }
  const key = coalesce && `${tab.id}:${coalesce}`;
  const joined = !!key && coalescing?.key === key && Date.now() - coalescing.at < 1500 && tab.past.length > 0;
  coalescing = key ? { key, at: Date.now() } : null;
  updateActive(() => ({
    file: next.file,
    currentId,
    followSave: false,
    past: joined ? tab.past : [...tab.past.slice(-HISTORY_LIMIT), { file: tab.file, currentId: tab.currentId }],
    future: [],
  }));
}

function travel(from: "past" | "future", to: "past" | "future"): void {
  coalescing = null;
  updateActive((tab) => {
    const snapshot = tab[from].at(-1);
    if (!snapshot) return {};
    return {
      ...snapshot,
      followSave: false,
      [from]: tab[from].slice(0, -1),
      [to]: [...tab[to], { file: tab.file, currentId: tab.currentId }],
    };
  });
}
export const undo = () => travel("past", "future");
export const redo = () => travel("future", "past");

export const editNode = (id: string, patch: Partial<CopenNode>, coalesce?: string) =>
  edit((tab) => ({ file: patchNode(tab.file, id, patch) }), coalesce);

/** Gives a move a sound effect. A clip of the user's own is stored in the study along with it. */
export const setNodeSound = (id: string, sound: string | null, clip?: OwnSound) =>
  edit((tab) => {
    const file = patchNode(tab.file, id, { sound });
    return { file: sound && clip ? { ...file, sounds: { ...file.sounds, [sound]: clip } } : file };
  });

export function editMeta(patch: Partial<CopenMeta>): void {
  edit((tab) => ({ file: { ...tab.file, meta: { ...tab.file.meta, ...patch } } }));
  if (patch.side && useSettings.getState().autoOrient) updateActive(() => ({ orientation: patch.side! }));
}

/** Stores what the engine found. Not an undo step, and it never replaces a badge chosen by hand. */
export function applyEngineFacts(tabId: string, nodeId: string, facts: EngineFacts): void {
  updateTab(tabId, (tab) => {
    const node = tab.file.tree.nodes[nodeId];
    if (!node) return {};
    const { badge, ...score } = facts;
    const patch: Partial<CopenNode> = { ...score };
    if (badge !== undefined && !node.badgeManual) patch.badge = badge;
    const changed = (Object.keys(patch) as (keyof CopenNode)[]).some((key) => patch[key] !== node[key]);
    return changed ? { file: patchNode(tab.file, nodeId, patch) } : {};
  });
}

// ---------------------------------------------------------------- moving around

function soundFor(tab: Tab, id: string): void {
  const { moveSounds, effects } = useSettings.getState();
  playArrival(tab.file, id, { moves: moveSounds, effects });
}

export function goTo(id: string): void {
  const tab = activeTab();
  if (!tab || tab.currentId === id || !tab.file.tree.nodes[id]) return;
  // Stepping back is silent, as on a real board: only a move that is played makes a sound.
  if (tab.file.tree.nodes[tab.currentId]?.parentId !== id) soundFor(tab, id);
  else stopEffect();
  updateActive(() => ({ currentId: id, scratch: EMPTY_DRAWING }));
}

/** Plays any legal move from the current position. Returns false when chess rules forbid it. */
export function playMove(move: string | { from: string; to: string; promotion?: Promotion }): boolean {
  const tab = activeTab();
  if (!tab) return false;
  const played = tryMove(tab.file.tree.nodes[tab.currentId]!.fen, move);
  if (!played) return false;
  const { file, id } = addMove(tab.file, tab.currentId, played);
  if (file === tab.file) goTo(id);
  else {
    edit(() => ({ file, currentId: id }));
    updateActive(() => ({ scratch: EMPTY_DRAWING }));
    soundFor(activeTab()!, id);
  }
  return true;
}

export const flipBoard = () => updateActive((tab) => ({ orientation: tab.orientation === "w" ? "b" : "w" }));

export function draw(from: string, to: string, invertTarget: boolean): void {
  const { drawColor, drawTarget } = useSettings.getState();
  const tab = activeTab();
  if (!tab) return;
  if ((drawTarget === "scratch") !== invertTarget) {
    updateActive(() => ({ scratch: toggleMark(tab.scratch, from, to, drawColor) }));
  } else {
    const { arrows, highlights } = tab.file.tree.nodes[tab.currentId]!;
    editNode(tab.currentId, toggleMark({ arrows, highlights }, from, to, drawColor));
  }
}
/** Marks for the camera only. Reel mode uses this, so presenting never changes the study. */
export const drawScratch = (from: string, to: string) =>
  updateActive((tab) => ({ scratch: toggleMark(tab.scratch, from, to, useSettings.getState().drawColor) }));
export const clearScratch = () => updateActive(() => ({ scratch: EMPTY_DRAWING }));

// ---------------------------------------------------------------- saving and the library

export async function refreshLibrary(): Promise<void> {
  const { library } = get();
  set({ folders: library ? await library.list() : [] });
}

export async function setLibrary(library: Library | null): Promise<void> {
  const changed = get().library !== null;
  set((s) => ({
    library,
    // Paths belong to the old library, so studies from it must be saved somewhere again.
    tabs: changed ? s.tabs.map((t) => (t.location?.kind === "library" ? { ...t, location: null, saved: null, followSave: false } : t)) : s.tabs,
  }));
  await refreshLibrary();
}

/** Writes a study and marks it clean. Edits made while the write is running stay dirty. */
export async function writeTab(id: string, location: Location): Promise<void> {
  const tab = get().tabs.find((t) => t.id === id);
  if (!tab) return;
  const stamped: CopenFile = { ...pruneSounds(tab.file), meta: { ...tab.file.meta, updatedAt: new Date().toISOString() } };
  const bytes = encodeCopen(stamped);
  if (location.kind === "library") await get().library!.write(location.path, bytes);
  else await writeDiskFile(location.path, bytes);
  updateTab(id, (now) => ({
    location,
    saved: stamped,
    file: now.file === tab.file ? stamped : now.file,
    followSave: now.file === tab.file,
  }));
  if (location.kind === "library") await refreshLibrary();
}

/** Keeps open tabs pointing at the right place after a rename. */
export function relocate(from: string, to: string): void {
  set((s) => ({
    tabs: s.tabs.map((t) => {
      if (t.location?.kind !== "library") return t;
      const { path } = t.location;
      if (path === from) return { ...t, location: { kind: "library", path: to } };
      if (splitPath(path)[0] === from) return { ...t, location: { kind: "library", path: to + path.slice(from.length) } };
      return t;
    }),
  }));
}

/** A deleted file's tab stays open as unsaved work, so deleting the wrong one is recoverable. */
export function detach(path: string): void {
  set((s) => ({
    tabs: s.tabs.map((t) =>
      t.location?.kind === "library" && (t.location.path === path || splitPath(t.location.path)[0] === path)
        ? { ...t, location: null, saved: null, followSave: false }
        : t,
    ),
  }));
}
