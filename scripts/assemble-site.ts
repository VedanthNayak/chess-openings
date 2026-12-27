/** Places the built viewer inside the built store, so one static upload serves both from one origin. */
import { cp, rm } from "node:fs/promises";
import path from "node:path";

const repo = path.resolve(import.meta.dirname, "..");
const target = path.join(repo, "apps/store/dist/viewer");
await rm(target, { recursive: true, force: true });
await cp(path.join(repo, "apps/viewer/dist"), target, { recursive: true });
console.log("Site ready in apps/store/dist (viewer at /viewer/).");
