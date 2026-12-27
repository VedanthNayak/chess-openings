import { invoke } from "@tauri-apps/api/core";
import { desktop } from "./platform";

export interface LibraryFile {
  /** `Folder/file.copen`, always with a forward slash. */
  path: string;
  name: string;
}

export interface LibraryFolder {
  name: string;
  files: LibraryFile[];
}

/** One folder level of .copen files, the same shape as Openings/ in the repository. */
export interface Library {
  kind: "desktop" | "project" | "folder" | "browser";
  label: string;
  list(): Promise<LibraryFolder[]>;
  read(path: string): Promise<Uint8Array>;
  write(path: string, bytes: Uint8Array): Promise<void>;
  exists(path: string): Promise<boolean>;
  createFolder(name: string): Promise<void>;
  /** Works for a folder (`Name`) or a file (`Folder/name.copen`). */
  rename(from: string, to: string): Promise<void>;
  remove(path: string): Promise<void>;
}

const EXTENSION = ".copen";
export const isCopenName = (name: string) => name.endsWith(EXTENSION) && !name.startsWith(".");
export const splitPath = (path: string): [folder: string, file: string] => {
  const slash = path.indexOf("/");
  return slash < 0 ? [path, ""] : [path.slice(0, slash), path.slice(slash + 1)];
};
export const stripExtension = (name: string) => (name.endsWith(EXTENSION) ? name.slice(0, -EXTENSION.length) : name);

const byName = (a: { name: string }, b: { name: string }) =>
  a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });

function toFolders(names: Iterable<string>, paths: Iterable<string>): LibraryFolder[] {
  const folders = new Map([...names].map((name) => [name, { name, files: [] as LibraryFile[] }]));
  for (const path of paths) {
    const [folder, name] = splitPath(path);
    if (!folders.has(folder)) folders.set(folder, { name: folder, files: [] });
    folders.get(folder)!.files.push({ path, name });
  }
  return [...folders.values()].map((f) => ({ ...f, files: f.files.sort(byName) })).sort(byName);
}

/** Why a file or folder name would fail on some operating system, or null when it is fine everywhere. */
export function nameProblem(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return "Enter a name.";
  if (/[<>:"/\\|?*\u0000-\u001f]/.test(trimmed)) return 'Names cannot contain < > : " / \\ | ? *';
  if (/^\.|\.$/.test(trimmed)) return "Names cannot start or end with a dot.";
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(trimmed)) return "Windows reserves that name. Choose another.";
  if (trimmed.length > 100) return "Keep names under 100 characters.";
  return null;
}

const plain = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f'’]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 80);
/** "Sicilian Defense" to `Sicilian_Defense`. */
export const folderSlug = (opening: string) => plain(opening) || "Unsorted";
/** "Najdorf, English Attack" to `najdorf_english_attack`. */
export const fileSlug = (line: string) => plain(line).toLowerCase() || "untitled";

/** `name.copen`, then `name_2.copen`, and so on, until one is free. */
export async function freePath(library: Library, folder: string, stem: string): Promise<string> {
  for (let n = 1; ; n++) {
    const path = `${folder}/${stem}${n === 1 ? "" : `_${n}`}${EXTENSION}`;
    if (!(await library.exists(path))) return path;
  }
}

export async function duplicateFolder(library: Library, name: string): Promise<string> {
  const taken = new Set((await library.list()).map((f) => f.name.toLowerCase()));
  let copy = `${name}_copy`;
  for (let n = 2; taken.has(copy.toLowerCase()); n++) copy = `${name}_copy_${n}`;
  const folder = (await library.list()).find((f) => f.name === name);
  await library.createFolder(copy);
  for (const file of folder?.files ?? []) await library.write(`${copy}/${file.name}`, await library.read(file.path));
  return copy;
}

// ---------------------------------------------------------------- localStorage

const FOLDERS_KEY = "copen:folders";
const FILE_PREFIX = "copen:file:";

const toBase64 = (bytes: Uint8Array) => {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
};

export function browserLibrary(storage: Storage = localStorage): Library {
  const folders = (): string[] => JSON.parse(storage.getItem(FOLDERS_KEY) ?? "[]");
  const setFolders = (names: Iterable<string>) => storage.setItem(FOLDERS_KEY, JSON.stringify([...new Set(names)]));
  const paths = () =>
    Object.keys(storage)
      .filter((key) => key.startsWith(FILE_PREFIX))
      .map((key) => key.slice(FILE_PREFIX.length));
  const raw = (path: string) => {
    const value = storage.getItem(FILE_PREFIX + path);
    if (value === null) throw new Error(`${path} no longer exists.`);
    return value;
  };
  const put = (path: string, value: string) => {
    try {
      storage.setItem(FILE_PREFIX + path, value);
    } catch {
      throw new Error("Browser storage is full. Export some files, or connect a folder instead.");
    }
  };

  return {
    kind: "browser",
    label: "This browser",
    list: async () => toFolders(folders(), paths()),
    read: async (path) => Uint8Array.from(atob(raw(path)), (c) => c.charCodeAt(0)),
    write: async (path, bytes) => {
      put(path, toBase64(bytes));
      setFolders([...folders(), splitPath(path)[0]]);
    },
    exists: async (path) => (path.includes("/") ? storage.getItem(FILE_PREFIX + path) !== null : folders().includes(path)),
    createFolder: async (name) => setFolders([...folders(), name]),
    rename: async (from, to) => {
      if (from.includes("/")) {
        const value = raw(from);
        storage.removeItem(FILE_PREFIX + from);
        put(to, value);
        return;
      }
      for (const path of paths().filter((p) => p.startsWith(`${from}/`))) {
        const value = raw(path);
        storage.removeItem(FILE_PREFIX + path);
        put(to + path.slice(from.length), value);
      }
      setFolders(folders().map((name) => (name === from ? to : name)));
    },
    remove: async (target) => {
      if (target.includes("/")) return storage.removeItem(FILE_PREFIX + target);
      for (const path of paths().filter((p) => p.startsWith(`${target}/`))) storage.removeItem(FILE_PREFIX + path);
      setFolders(folders().filter((name) => name !== target));
    },
  };
}

// ---------------------------------------------------------------- Openings/ through the local server

/** Reads and writes the project's Openings folder by way of the server that Studio runs from. */
function projectLibrary(warn: (text: string) => void): Library {
  const call = async (method: string, route: string, params: Record<string, string> = {}, body?: Uint8Array) => {
    const query = new URLSearchParams(params);
    let response: Response;
    try {
      response = await fetch(`/__openings${route}?${query}`, {
        method,
        headers: { "x-opening-studio": "1" },
        body: body as Uint8Array<ArrayBuffer> | undefined,
      });
    } catch {
      throw new Error("Studio's start window is closed, so nothing can be saved. Start it again, then retry. Keep this tab open.");
    }
    if (!response.ok) {
      const { message } = (await response.json().catch(() => ({}))) as { message?: string };
      throw new Error(message ?? "The Openings folder could not be reached.");
    }
    const warning = response.headers.get("x-publish-warning");
    if (warning) warn(`Your study is saved, but the website did not update. ${decodeURIComponent(warning)}`);
    return response;
  };
  return {
    kind: "project",
    label: "Openings",
    async list() {
      const folders = (await (await call("GET", "/")).json()) as { name: string; files: string[] }[];
      return toFolders(
        folders.map((f) => f.name),
        folders.flatMap((f) => f.files.map((file) => `${f.name}/${file}`)),
      );
    },
    read: async (path) => new Uint8Array(await (await call("GET", "/file", { path })).arrayBuffer()),
    write: async (path, bytes) => void (await call("PUT", "/file", { path }, bytes)),
    exists: async (path) => (await call("GET", "/exists", { path })).json(),
    createFolder: async (name) => void (await call("POST", "/folder", { path: name })),
    rename: async (from, to) => void (await call("POST", "/rename", { path: from, to })),
    remove: async (path) => void (await call("DELETE", "/", { path })),
  };
}

/** Moves studies saved inside this browser into `target`. Each leaves the browser only once it is safely written. */
export async function moveFromBrowser(target: Library): Promise<number> {
  const source = browserLibrary();
  let moved = 0;
  for (const folder of await source.list()) {
    for (const file of folder.files) {
      const bytes = await source.read(file.path);
      await target.write(await freePath(target, folder.name, stripExtension(file.name)), bytes);
      await source.remove(file.path);
      moved++;
    }
    await source.remove(folder.name);
  }
  return moved;
}

// ---------------------------------------------------------------- File System Access API (Chrome, Edge)

type DirectoryHandle = FileSystemDirectoryHandle & {
  requestPermission(options: { mode: "readwrite" }): Promise<PermissionState>;
  queryPermission(options: { mode: "readwrite" }): Promise<PermissionState>;
};
declare global {
  interface Window {
    showDirectoryPicker?(options: { mode: "readwrite"; id?: string }): Promise<FileSystemDirectoryHandle>;
  }
}

export const canConnectFolder = !desktop && typeof window !== "undefined" && "showDirectoryPicker" in window;

async function copyDirectory(from: FileSystemDirectoryHandle, to: FileSystemDirectoryHandle): Promise<void> {
  for await (const [name, handle] of from.entries()) {
    if (handle.kind === "directory") {
      await copyDirectory(handle as FileSystemDirectoryHandle, await to.getDirectoryHandle(name, { create: true }));
    } else {
      await writeHandle(to, name, await (await (handle as FileSystemFileHandle).getFile()).arrayBuffer());
    }
  }
}

async function writeHandle(directory: FileSystemDirectoryHandle, name: string, data: ArrayBuffer | Uint8Array) {
  const writable = await (await directory.getFileHandle(name, { create: true })).createWritable();
  await writable.write(data as ArrayBuffer);
  await writable.close();
}

export function folderLibrary(root: FileSystemDirectoryHandle): Library {
  const locate = async (path: string, create = false) => {
    const [folder, name] = splitPath(path);
    return { directory: await root.getDirectoryHandle(folder, { create }), name };
  };
  const exists = async (path: string) => {
    try {
      const { directory, name } = await locate(path);
      if (name) await directory.getFileHandle(name);
      return true;
    } catch {
      return false;
    }
  };
  const read = async (path: string) => {
    const { directory, name } = await locate(path);
    return new Uint8Array(await (await (await directory.getFileHandle(name)).getFile()).arrayBuffer());
  };
  const move = async (from: string, to: string) => {
    // The API has no portable rename, so copy everything first and delete only once that worked.
    if (from.includes("/")) {
      const target = await locate(to, true);
      await writeHandle(target.directory, target.name, await read(from));
      const source = await locate(from);
      await source.directory.removeEntry(source.name);
    } else {
      await copyDirectory(await root.getDirectoryHandle(from), await root.getDirectoryHandle(to, { create: true }));
      await root.removeEntry(from, { recursive: true });
    }
  };
  return {
    kind: "folder",
    label: root.name,
    async list() {
      const names: string[] = [];
      const paths: string[] = [];
      for await (const [name, handle] of root.entries()) {
        if (handle.kind !== "directory" || name.startsWith(".")) continue;
        names.push(name);
        for await (const [file, child] of (handle as FileSystemDirectoryHandle).entries()) {
          if (child.kind === "file" && isCopenName(file)) paths.push(`${name}/${file}`);
        }
      }
      return toFolders(names, paths);
    },
    read,
    async write(path, bytes) {
      const { directory, name } = await locate(path, true);
      await writeHandle(directory, name, bytes);
    },
    exists,
    createFolder: async (name) => void (await root.getDirectoryHandle(name, { create: true })),
    async rename(from, to) {
      if (from.toLowerCase() === to.toLowerCase()) {
        // On Windows and macOS both names are the same entry: copying onto it and deleting would lose it.
        const aside = `${from}.renaming`;
        await move(from, aside);
        await move(aside, to);
      } else await move(from, to);
    },
    async remove(path) {
      const { directory, name } = await locate(path);
      if (name) await directory.removeEntry(name);
      else await root.removeEntry(path, { recursive: true });
    },
  };
}

/** Directory handles can only be kept in IndexedDB. */
export function handleStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("opening-studio", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("handles");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const request = run(open.result.transaction("handles", mode).objectStore("handles"));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      request.transaction!.oncomplete = () => open.result.close();
    };
  });
}

// ---------------------------------------------------------------- Tauri

const DESKTOP_KEY = "copen:library-path";

export function desktopLibrary(root: string): Library {
  const fs = () => import("@tauri-apps/plugin-fs");
  const resolve = async (path: string) => (await import("@tauri-apps/api/path")).join(root, ...path.split("/"));
  return {
    kind: "desktop",
    label: root.split(/[\\/]/).filter(Boolean).at(-1) ?? root,
    async list() {
      const { readDir } = await fs();
      const names = (await readDir(root)).filter((e) => e.isDirectory && !e.name.startsWith(".")).map((e) => e.name);
      const files = await Promise.all(
        names.map(async (name) =>
          (await readDir(await resolve(name))).filter((e) => e.isFile && isCopenName(e.name)).map((e) => `${name}/${e.name}`),
        ),
      );
      return toFolders(names, files.flat());
    },
    read: async (path) => (await fs()).readFile(await resolve(path)),
    async write(path, bytes) {
      const { mkdir, writeFile, rename } = await fs();
      await mkdir(await resolve(splitPath(path)[0]), { recursive: true });
      // Through a temporary file, so a crash in the middle of a save cannot destroy the last version.
      const target = await resolve(path);
      await writeFile(`${target}.saving`, bytes);
      await rename(`${target}.saving`, target);
    },
    exists: async (path) => (await fs()).exists(await resolve(path)),
    createFolder: async (name) => (await fs()).mkdir(await resolve(name), { recursive: true }),
    rename: async (from, to) => (await fs()).rename(await resolve(from), await resolve(to)),
    remove: async (path) => (await fs()).remove(await resolve(path), { recursive: !path.includes("/") }),
  };
}

// ---------------------------------------------------------------- choosing one

/** Asks for a folder. Returns null when cancelled. */
export async function chooseLibrary(): Promise<Library | null> {
  if (desktop) {
    const { open } = await import("@tauri-apps/plugin-dialog");
    // `recursive` lets the app read inside the folder; the persisted-scope plugin remembers it.
    const path = await open({ directory: true, recursive: true, title: "Choose your Openings folder" });
    if (!path) return null;
    localStorage.setItem(DESKTOP_KEY, path);
    return desktopLibrary(path);
  }
  try {
    const handle = await window.showDirectoryPicker!({ mode: "readwrite", id: "openings" });
    await handleStore("readwrite", (store) => store.put(handle, "library"));
    return folderLibrary(handle);
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return null;
    throw error;
  }
}

export async function disconnectFolder(): Promise<Library> {
  await handleStore("readwrite", (store) => store.delete("library"));
  return browserLibrary();
}

export interface Restored {
  library: Library | null;
  /** The browser wants a click before it will reopen the last folder. */
  reconnect: (() => Promise<Library | null>) | null;
}

export async function restoreLibrary(warn: (text: string) => void): Promise<Restored> {
  if (desktop) {
    const path = localStorage.getItem(DESKTOP_KEY);
    if (path) {
      const library = desktopLibrary(path);
      if (await library.list().then(() => true, () => false)) return { library, reconnect: null };
    }
    const fallback = await invoke<string>("default_library").catch(() => null);
    return { library: fallback ? desktopLibrary(fallback) : null, reconnect: null };
  }
  if (import.meta.env.DEV) {
    const library = projectLibrary(warn);
    if (await library.list().then(() => true, () => false)) return { library, reconnect: null };
  }
  if (canConnectFolder) {
    const handle = await handleStore<DirectoryHandle | undefined>("readonly", (s) => s.get("library")).catch(() => undefined);
    if (handle) {
      if ((await handle.queryPermission({ mode: "readwrite" })) === "granted") {
        return { library: folderLibrary(handle), reconnect: null };
      }
      return {
        library: browserLibrary(),
        reconnect: async () =>
          (await handle.requestPermission({ mode: "readwrite" })) === "granted" ? folderLibrary(handle) : null,
      };
    }
  }
  return { library: browserLibrary(), reconnect: null };
}
