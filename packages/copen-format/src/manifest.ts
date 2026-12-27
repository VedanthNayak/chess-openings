import type { CopenMeta } from "./schema";

/** One file in `openings-index.json`, as written by `pnpm sync:openings`. */
export interface ManifestEntry extends CopenMeta {
  /** Path inside Openings/, with forward slashes. */
  path: string;
  /** Path of the published copy, relative to the manifest. */
  file: string;
  bytes: number;
  /** Start of the SHA-256. Changes whenever the file does, so it also busts caches. */
  hash: string;
  moves: number;
  /** Position shown on the catalog card: the main line at the preview depth. */
  previewFen: string;
}
