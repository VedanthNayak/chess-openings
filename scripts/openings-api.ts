import { mkdir, readFile, readdir, rename, rm, rmdir, stat } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import { openCopen } from "@opening-studio/copen-format/chess";
import { replaceFile, retryBusy } from "./sync";

/**
 * Lets Studio read and write Openings/ through its local server, so saving to disk works in every
 * browser. It answers only pages served from this computer, and touches only .copen files.
 */
export const API_PATH = "/__openings";
export const API_HEADER = "x-opening-studio";
export const WARNING_HEADER = "x-publish-warning";
const MAX_BYTES = 32 * 1024 * 1024;

class RequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const isLocal = (host: string) => /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);

/** Blocks other websites: they cannot send the header without permission, and their origin differs. */
function assertTrusted(request: IncomingMessage): void {
  const { host = "", origin } = request.headers;
  if (!isLocal(host) || !request.headers[API_HEADER] || (origin && origin !== `http://${host}`)) {
    throw new RequestError(403, "Only Studio on this computer can use this address.");
  }
}

/** `Folder` or `Folder/file.copen`, nothing else, as an absolute path inside `root`. */
function locate(root: string, value: string | null, kind: "file" | "folder" | "any" = "any"): string {
  const parts = (value ?? "").split("/");
  const fine = parts.every((p) => p.trim() === p && p !== "" && !/^\.|\.$|[<>:"\\|?*\u0000-\u001f]/.test(p));
  const isFile = parts.length === 2 && parts[1]!.endsWith(".copen");
  if (!fine || (!isFile && parts.length !== 1) || (kind === "file" && !isFile) || (kind === "folder" && isFile)) {
    throw new RequestError(400, "That name cannot be used.");
  }
  return path.join(root, ...parts);
}

const exists = (target: string) => stat(target).then(() => true, () => false);

async function readBody(request: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BYTES) throw new RequestError(413, "That study is too large to save.");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function list(root: string) {
  const entries = await readdir(root, { withFileTypes: true });
  const folders = entries.filter((e) => e.isDirectory() && !e.name.startsWith("."));
  return Promise.all(
    folders.map(async ({ name }) => ({
      name,
      files: (await readdir(path.join(root, name), { withFileTypes: true }))
        .filter((e) => e.isFile() && e.name.endsWith(".copen") && !e.name.startsWith("."))
        .map((e) => e.name),
    })),
  );
}

/** Deletes a folder's studies, then the folder. Anything else kept in there is left alone. */
async function removeFolder(folder: string): Promise<void> {
  for (const name of await readdir(folder)) {
    if (name.endsWith(".copen")) await retryBusy(() => rm(path.join(folder, name)));
  }
  await rmdir(folder).catch(() => {
    throw new RequestError(409, "The studies were deleted, but the folder stays because it holds other files.");
  });
}

async function handle(root: string, request: IncomingMessage): Promise<{ body?: unknown; bytes?: Buffer; changed?: boolean }> {
  assertTrusted(request);
  const url = new URL(request.url ?? "/", "http://localhost");
  const target = url.searchParams.get("path");
  switch (`${request.method} ${url.pathname.slice(API_PATH.length) || "/"}`) {
    case "GET /":
      await mkdir(root, { recursive: true });
      return { body: await list(root) };
    case "GET /exists":
      return { body: await exists(locate(root, target)) };
    case "GET /file":
      return { bytes: await readFile(locate(root, target, "file")) };
    case "PUT /file": {
      const file = locate(root, target, "file");
      const bytes = await readBody(request);
      openCopen(bytes);
      await mkdir(path.dirname(file), { recursive: true });
      // Through a temporary file, so a crash in the middle cannot destroy the last version.
      await replaceFile(file, bytes);
      return { changed: true };
    }
    case "POST /folder":
      await mkdir(locate(root, target, "folder"), { recursive: true });
      return {};
    case "POST /rename": {
      const from = locate(root, target);
      const to = locate(root, url.searchParams.get("to"), from.endsWith(".copen") ? "file" : "folder");
      if (from.toLowerCase() !== to.toLowerCase() && (await exists(to))) {
        throw new RequestError(409, "Something with that name already exists.");
      }
      await retryBusy(() => rename(from, to));
      return { changed: true };
    }
    case "DELETE /": {
      const doomed = locate(root, target);
      if (target!.includes("/")) await retryBusy(() => rm(doomed));
      else await removeFolder(doomed);
      return { changed: true };
    }
    default:
      throw new RequestError(404, "Unknown request.");
  }
}

/** `onChange` runs after studies change, and is what keeps the store up to date. */
export function openingsApi(root: string, onChange: () => Promise<unknown>) {
  let publishing: Promise<unknown> = Promise.resolve();
  return async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    try {
      const { body, bytes, changed } = await handle(root, request);
      if (changed) {
        // One at a time. The study is safe by now, so a problem here is a warning, not a failed save.
        const run = publishing.then(onChange);
        publishing = run.catch(() => undefined);
        await run.catch((error: unknown) => {
          console.error(error);
          const reason = error instanceof Error ? error.message : String(error);
          response.setHeader(WARNING_HEADER, encodeURIComponent(reason));
        });
      }
      response.setHeader("cache-control", "no-store");
      response.setHeader("content-type", bytes ? "application/octet-stream" : "application/json");
      response.end(bytes ?? JSON.stringify(body ?? null));
    } catch (error) {
      const missing = (error as NodeJS.ErrnoException).code === "ENOENT";
      const refused = error instanceof RequestError ? error.status : missing ? 404 : 500;
      response.statusCode = refused;
      response.setHeader("content-type", "application/json");
      const message = missing ? "That file no longer exists." : error instanceof Error ? error.message : String(error);
      response.end(JSON.stringify({ message }));
    }
  };
}
