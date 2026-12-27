/** Copies the built viewer into docs/, the folder GitHub Pages serves as the public website. */
import { cp, rm, writeFile } from "node:fs/promises";
import path from "node:path";

const repo = path.resolve(import.meta.dirname, "..");
const docs = path.join(repo, "docs");
await rm(docs, { recursive: true, force: true });
await cp(path.join(repo, "apps/viewer/dist"), docs, { recursive: true });
// Without this file GitHub runs the folder through its blog builder.
await writeFile(path.join(docs, ".nojekyll"), "");
console.log("Viewer copied to docs/. Commit and push to update the website.");
