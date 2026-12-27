import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createCopen, createNode, encodeCopen } from "@opening-studio/copen-format";
import { tryMove } from "@opening-studio/copen-format/chess";
import { afterEach, beforeEach, expect, it } from "vitest";
import { syncOpenings } from "./sync";

let dir: string;
let source: string;
let targets: string[];
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "copen-sync-"));
  source = path.join(dir, "Openings");
  targets = [path.join(dir, "studio"), path.join(dir, "store")];
  await mkdir(source);
});
afterEach(() => rm(dir, { recursive: true }));

function study(title: string): Uint8Array {
  const file = createCopen({ title, updatedAt: "2026-01-01T00:00:00Z", previewPlies: 1 });
  const root = file.tree.nodes.root!;
  const { san, fen } = tryMove(root.fen, "e4")!;
  file.tree.nodes.a = createNode({ id: "a", san, fen, parentId: "root" });
  root.childrenIds.push("a");
  return encodeCopen(file);
}
async function put(relative: string, bytes: Uint8Array) {
  await mkdir(path.dirname(path.join(source, relative)), { recursive: true });
  await writeFile(path.join(source, relative), bytes);
}
const manifestOf = (target: string) => readFile(path.join(target, "openings-index.json"), "utf8");

it("writes an empty manifest when there are no openings", async () => {
  await writeFile(path.join(source, ".gitkeep"), "");
  await syncOpenings(source, targets);
  expect(await manifestOf(targets[0]!)).toBe("[]\n");
});

it("copies files, sorts entries and gives every app the same manifest", async () => {
  await put("Sicilian/b.copen", study("B"));
  await put("Caro_Kann/a.copen", study("A"));
  const entries = await syncOpenings(source, targets);
  expect(entries.map((e) => e.path)).toEqual(["Caro_Kann/a.copen", "Sicilian/b.copen"]);
  expect(entries[0]).toMatchObject({ title: "A", moves: 1, file: "openings/Caro_Kann/a.copen" });
  expect(entries[0]!.previewFen).toContain("4P3");
  const first = await manifestOf(targets[0]!);
  expect(await manifestOf(targets[1]!)).toBe(first);
  await syncOpenings(source, targets);
  expect(await manifestOf(targets[0]!)).toBe(first);
});

it("follows in-place swaps and removes deleted files", async () => {
  await put("Sicilian/a.copen", study("Old"));
  await put("Sicilian/b.copen", study("Gone"));
  const [before] = await syncOpenings(source, targets);
  await put("Sicilian/a.copen", study("New"));
  await rm(path.join(source, "Sicilian/b.copen"));
  const [after, ...rest] = await syncOpenings(source, targets);
  expect(rest).toEqual([]);
  expect(after!.title).toBe("New");
  expect(after!.hash).not.toBe(before!.hash);
  expect(await readdir(path.join(targets[1]!, "openings/Sicilian"))).toEqual(["a.copen"]);
});

it("never recreates the published folder, which Windows forbids while the store runs", async () => {
  await put("Sicilian/a.copen", study("Old"));
  await syncOpenings(source, targets);
  const folder = path.join(targets[1]!, "openings/Sicilian");
  const before = (await stat(folder)).ino;
  await put("Sicilian/a.copen", study("New"));
  await syncOpenings(source, targets);
  expect((await stat(folder)).ino).toBe(before);
  expect(await readdir(folder)).toEqual(["a.copen"]);
});

it("changes nothing when a file is damaged, and names it", async () => {
  await put("Sicilian/a.copen", study("Good"));
  await syncOpenings(source, targets);
  const before = await manifestOf(targets[0]!);
  await put("Sicilian/bad.copen", new Uint8Array([1, 2, 3]));
  await expect(syncOpenings(source, targets)).rejects.toThrow(/Sicilian\/bad\.copen/);
  expect(await manifestOf(targets[0]!)).toBe(before);
});
