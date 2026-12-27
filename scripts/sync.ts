import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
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
    await rm(path.join(dir, FILES_DIR), { recursive: true, force: true });
    await mkdir(dir, { recursive: true });
    for (const { entry, bytes } of loaded) {
      const target = path.join(dir, entry.file);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, bytes);
    }
    await writeFile(path.join(dir, MANIFEST_NAME), json);
  }
  return manifest;
}
