import { expect, it } from "vitest";
import { browserLibrary, duplicateFolder, fileSlug, folderSlug, freePath, nameProblem } from "../src/lib/library";

/** localStorage keeps its entries as own keys, so a Proxy-free stand-in has to as well. */
function memoryStorage(): Storage {
  const store = Object.create({
    getItem(this: Record<string, string>, key: string) {
      return Object.hasOwn(this, key) ? this[key] : null;
    },
    setItem(this: Record<string, string>, key: string, value: string) {
      this[key] = value;
    },
    removeItem(this: Record<string, string>, key: string) {
      delete this[key];
    },
  });
  return store as Storage;
}
const bytes = (...values: number[]) => new Uint8Array(values);

it("creates, renames, duplicates and deletes files and folders", async () => {
  const library = browserLibrary(memoryStorage());
  await library.createFolder("Empty");
  await library.write("Sicilian/najdorf.copen", bytes(0, 200, 255));
  await library.write("Sicilian/line_10.copen", bytes(1));
  await library.write("Sicilian/line_2.copen", bytes(2));
  expect((await library.list()).map((f) => [f.name, f.files.map((x) => x.name)])).toEqual([
    ["Empty", []],
    ["Sicilian", ["line_2.copen", "line_10.copen", "najdorf.copen"]],
  ]);
  expect(await library.read("Sicilian/najdorf.copen")).toEqual(bytes(0, 200, 255));

  await library.rename("Sicilian", "Najdorf");
  expect(await library.exists("Sicilian/najdorf.copen")).toBe(false);
  expect(await library.read("Najdorf/najdorf.copen")).toEqual(bytes(0, 200, 255));

  expect(await duplicateFolder(library, "Najdorf")).toBe("Najdorf_copy");
  expect(await duplicateFolder(library, "Najdorf")).toBe("Najdorf_copy_2");
  expect(await freePath(library, "Najdorf", "najdorf")).toBe("Najdorf/najdorf_2.copen");

  await library.remove("Najdorf");
  await library.remove("Najdorf_copy/line_2.copen");
  expect((await library.list()).map((f) => [f.name, f.files.length])).toEqual([
    ["Empty", 0],
    ["Najdorf_copy", 2],
    ["Najdorf_copy_2", 3],
  ]);
});

it("makes safe names", () => {
  expect(folderSlug("Sicilian Defense")).toBe("Sicilian_Defense");
  expect(fileSlug("Najdorf, English Attack!")).toBe("najdorf_english_attack");
  expect(folderSlug("Grünfeld")).toBe("Grunfeld");
  expect(fileSlug("  ")).toBe("untitled");
  for (const bad of ["", "../x", "a/b", "a:b", ".hidden", "con", "NUL.copen"]) expect(nameProblem(bad), bad).toBeTruthy();
  expect(nameProblem("King's Indian")).toBeNull();
});
