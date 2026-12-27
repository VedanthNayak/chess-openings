import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { createServer, request as rawRequest, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { createCopen, encodeCopen } from "@opening-studio/copen-format";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { openingsApi } from "./openings-api";

let dir: string;
let root: string;
let server: Server;
let base: string;
const onChange = vi.fn(async () => undefined);
const study = encodeCopen(createCopen({ title: "A" }));

beforeEach(async () => {
  onChange.mockClear();
  dir = await mkdtemp(path.join(tmpdir(), "copen-api-"));
  root = path.join(dir, "Openings");
  server = createServer(openingsApi(root, onChange));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/__openings`;
});
afterEach(async () => {
  server.close();
  await rm(dir, { recursive: true });
});

const call = (method: string, route: string, body?: Uint8Array, headers: Record<string, string> = { "x-opening-studio": "1" }) =>
  fetch(base + route, { method, headers, body: body as BodyInit });
const at = (value: string) => `path=${encodeURIComponent(value)}`;

it("saves, lists, renames and deletes studies on disk", async () => {
  expect((await call("PUT", `/file?${at("Sicilian/a b#1.copen")}`, study)).status).toBe(200);
  expect(new Uint8Array(await readFile(path.join(root, "Sicilian/a b#1.copen")))).toEqual(study);
  expect(await (await call("GET", "")).json()).toEqual([{ name: "Sicilian", files: ["a b#1.copen"] }]);
  await call("POST", `/rename?${at("Sicilian")}&to=Najdorf`);
  expect(new Uint8Array(await (await call("GET", `/file?${at("Najdorf/a b#1.copen")}`)).arrayBuffer())).toEqual(study);
  expect(await (await call("GET", `/exists?${at("Sicilian")}`)).json()).toBe(false);
  await call("DELETE", `?${at("Najdorf")}`);
  expect(await readdir(root)).toEqual([]);
  expect(onChange).toHaveBeenCalledTimes(3);
});

it("refuses paths outside the folder and files that are not studies", async () => {
  await mkdir(root);
  await writeFile(path.join(dir, "secret.copen"), "x");
  for (const bad of ["../secret.copen", "..", "a/../../secret.copen", "/etc/passwd", "a\\..\\b.copen", "C:/x.copen", "a/b/c.copen", "a/x.txt", ""]) {
    expect((await call("GET", `/file?${at(bad)}`)).status, bad).toBe(400);
    expect((await call("DELETE", `?${at(bad)}`)).status, bad).toBe(400);
  }
  expect((await call("PUT", `/file?${at("a/b.copen")}`, new Uint8Array([1, 2]))).status).toBe(500);
  expect(await readdir(root)).toEqual([]);
});

it("keeps the save but reports it when the store could not be updated", async () => {
  onChange.mockRejectedValueOnce(new Error("Nothing was synced: b.copen"));
  const response = await call("PUT", `/file?${at("A/x.copen")}`, study);
  expect(response.status).toBe(200);
  expect(decodeURIComponent(response.headers.get("x-publish-warning")!)).toContain("b.copen");
  expect(await readdir(path.join(root, "A"))).toEqual(["x.copen"]);
  expect((await call("PUT", `/file?${at("A/x.copen")}`, study)).headers.get("x-publish-warning")).toBeNull();
});

it("refuses other websites", async () => {
  expect((await call("GET", "", undefined, {})).status).toBe(403);
  const status = (headers: Record<string, string>) =>
    new Promise((resolve) => rawRequest(base, { headers: { "x-opening-studio": "1", ...headers } }, (r) => resolve(r.statusCode)).end());
  expect(await status({ origin: "https://evil.example" })).toBe(403);
  expect(await status({ host: "evil.example" })).toBe(403);
  expect(await status({})).toBe(200);
});

it("does not overwrite on rename or delete files that are not studies", async () => {
  await call("PUT", `/file?${at("A/x.copen")}`, study);
  await call("PUT", `/file?${at("A/y.copen")}`, study);
  expect((await call("POST", `/rename?${at("A/x.copen")}&to=${encodeURIComponent("A/y.copen")}`)).status).toBe(409);
  await writeFile(path.join(root, "A/mine.txt"), "keep");
  expect((await call("DELETE", `?${at("A")}`)).status).toBe(409);
  expect(await readdir(path.join(root, "A"))).toEqual(["mine.txt"]);
});
