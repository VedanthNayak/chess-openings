import path from "node:path";
import { syncOpenings } from "./sync";

const repo = path.resolve(import.meta.dirname, "..");

try {
  const manifest = await syncOpenings(path.join(repo, "Openings"), [
    path.join(repo, "apps/studio/public"),
    path.join(repo, "apps/store/public"),
  ]);
  console.log(`Synced ${manifest.length} opening file${manifest.length === 1 ? "" : "s"}.`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
