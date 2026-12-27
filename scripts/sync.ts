import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, rename, rm, rmdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { lineFrom, type ManifestEntry } from "@opening-studio/copen-format";
import { openCopen } from "@opening-studio/copen-format/chess";

export const MANIFEST_NAME = "openings-index.json";
export const FILES_DIR = "openings";

async function findCopenFiles(root: string): Promise<string[]> {
  const entries = await readdir(root, { recursive: true, withFileTypes: true });
  return entries
    .filter((e) => e.isFile() && e.name.endsWith(".copen") && !e.name.startsWith("."))
    .map((e) => path.relative(root, path.join(e.parentPath, e.name)).split(path.sep).join("/"))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

/** Windows refuses to touch a file while another program, such as a virus scanner, has it open. Waiting a moment helps. */
export async function retryBusy<T>(action: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await action();
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code ?? "";
      if (attempt === 8 || !["EPERM", "EBUSY", "EACCES"].includes(code)) throw error;
      await new Promise((resolve) => setTimeout(resolve, attempt * 40));
    }
  }
}

export async function replaceFile(target: string, bytes: Uint8Array): Promise<void> {
  await retryBusy(() => writeFile(`${target}.saving`, bytes));
  await retryBusy(() => rename(`${target}.saving`, target));
}

async function writeIfChanged(target: string, bytes: Buffer): Promise<void> {
  const current = await readFile(target).catch(() => null);
  if (!current?.equals(bytes)) await replaceFile(target, bytes);
}

/**
 * Removes published files that no longer exist, one by one. The folder itself stays: the running
 * store watches it, and Windows does not let a watched folder be deleted and made again.
 */
async function removeStale(folder: string, keep: ReadonlySet<string>): Promise<void> {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true }).catch(() => []);
  const paths = entries.map((e) => ({ folder: e.isDirectory(), full: path.join(e.parentPath, e.name) }));
  for (const { full } of paths.filter((p) => !p.folder)) {
    if (!keep.has(path.relative(folder, full).split(path.sep).join("/"))) await retryBusy(() => rm(full, { force: true }));
  }
  // Deepest first. A folder that is still in use is harmless, so failing to remove it is fine.
  for (const { full } of paths.filter((p) => p.folder).reverse()) await rmdir(full).catch(() => undefined);
}

/**
 * Rebuilds the published copies and the manifest from `source`. Output depends only on the files,
 * so running it twice changes nothing. Every file is checked first: if one is bad, nothing is written.
 */
export async function syncOpenings(source: string, publicDirs: readonly string[]): Promise<ManifestEntry[]> {
  const loaded: { entry: ManifestEntry; bytes: Buffer }[] = [];
  const problems: string[] = [];

  for (const relative of await findCopenFiles(source)) {
    const bytes = await readFile(path.join(source, relative));
    try {
      const { meta, tree } = openCopen(bytes);
      const mainline = lineFrom(tree, tree.rootId);
      loaded.push({
        bytes,
        entry: {
          path: relative,
          file: `${FILES_DIR}/${relative}`,
          ...meta,
          bytes: bytes.length,
          hash: createHash("sha256").update(bytes).digest("hex").slice(0, 12),
          moves: Object.keys(tree.nodes).length - 1,
          previewFen: mainline[Math.min(meta.previewPlies, mainline.length - 1)]!.fen,
        },
      });
    } catch (error) {
      problems.push(`${relative}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  if (problems.length) throw new Error(`Nothing was synced. Fix these files first:\n  ${problems.join("\n  ")}`);

  const manifest = loaded.map((l) => l.entry);
  const json = `${JSON.stringify(manifest, null, 2)}\n`;
  for (const dir of publicDirs) {
    await mkdir(dir, { recursive: true });
    await removeStale(path.join(dir, FILES_DIR), new Set(loaded.map((l) => l.entry.path)));
    for (const { entry, bytes } of loaded) {
      const target = path.join(dir, entry.file);
      await mkdir(path.dirname(target), { recursive: true });
      await writeIfChanged(target, bytes);
    }
    await writeIfChanged(path.join(dir, MANIFEST_NAME), Buffer.from(json));
  }
  return manifest;
}
