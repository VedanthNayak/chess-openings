// Copies the single-threaded lite Stockfish build, which needs no cross-origin isolation headers.
import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const pkg = path.dirname(createRequire(import.meta.url).resolve("stockfish/package.json"));
const out = path.resolve(import.meta.dirname, "../public/engine");
mkdirSync(out, { recursive: true });
for (const [from, to] of [
  ["bin/stockfish-19-lite-single.js", "stockfish-19-lite-single.js"],
  ["bin/stockfish-19-lite-single.wasm", "stockfish-19-lite-single.wasm"],
  ["Copying.txt", "Copying.txt"],
]) {
  copyFileSync(path.join(pkg, from), path.join(out, to));
}
