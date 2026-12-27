import { isTauri } from "@tauri-apps/api/core";

export const desktop = isTauri();

/** An OS file outside the library that the app may write back to. */
export interface PickedFile {
  name: string;
  bytes: Uint8Array;
  /** Absolute path. Only known in the desktop app. */
  diskPath: string | null;
}

export const baseName = (path: string) => path.split(/[\\/]/).at(-1) ?? path;

export async function readDiskFile(path: string): Promise<PickedFile> {
  const { readFile } = await import("@tauri-apps/plugin-fs");
  return { name: baseName(path), bytes: await readFile(path), diskPath: path };
}

export async function pickFiles(kind: string, extensions: string[]): Promise<PickedFile[]> {
  if (desktop) {
    const { open } = await import("@tauri-apps/plugin-dialog");
    const paths = await open({ multiple: true, filters: [{ name: kind, extensions }] });
    return Promise.all((paths ?? []).map(readDiskFile));
  }
  const input = document.createElement("input");
  input.type = "file";
  input.multiple = true;
  input.accept = extensions.map((e) => `.${e}`).join(",");
  const files = await new Promise<File[]>((resolve) => {
    input.onchange = () => resolve([...(input.files ?? [])]);
    input.addEventListener("cancel", () => resolve([]));
    input.click();
  });
  return Promise.all(files.map(readBrowserFile));
}

export const readBrowserFile = async (file: File): Promise<PickedFile> => ({
  name: file.name,
  bytes: new Uint8Array(await file.arrayBuffer()),
  diskPath: null,
});

/** Writes a file the user picked. The app may touch only that exact path, so there is no temporary file. */
export async function writeDiskFile(path: string, bytes: Uint8Array): Promise<void> {
  const { writeFile } = await import("@tauri-apps/plugin-fs");
  await writeFile(path, bytes);
}

/** Hands a finished file to the user. Returns false when they cancel. */
export async function exportFile(name: string, data: Uint8Array | Blob, mime: string): Promise<boolean> {
  if (desktop) {
    const { save } = await import("@tauri-apps/plugin-dialog");
    const extension = name.split(".").at(-1)!;
    const path = await save({ defaultPath: name, filters: [{ name: extension.toUpperCase(), extensions: [extension] }] });
    if (!path) return false;
    const { writeFile } = await import("@tauri-apps/plugin-fs");
    await writeFile(path, data instanceof Blob ? new Uint8Array(await data.arrayBuffer()) : data);
    return true;
  }
  const blob = data instanceof Blob ? data : new Blob([data as Uint8Array<ArrayBuffer>], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}
