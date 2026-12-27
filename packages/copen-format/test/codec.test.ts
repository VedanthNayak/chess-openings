import { gzipSync, strToU8 } from "fflate";
import { describe, expect, it } from "vitest";
import {
  CopenError,
  HEADER_LENGTH,
  MAX_PAYLOAD_BYTES,
  createCopen,
  createNode,
  decodeCopen,
  encodeCopen,
  parseHeader,
  pruneSounds,
  rawPayload,
  subtree,
  truncateToPlies,
  type CopenFile,
} from "../src";
import { openCopen, tryMove } from "../src/chess";

function study(...lines: string[][]): CopenFile {
  const file = createCopen({ title: "Tëst ♞ study", updatedAt: "2026-01-02T03:04:05.000Z" });
  const { nodes } = file.tree;
  let n = 0;
  for (const line of lines) {
    let parent = nodes.root!;
    for (const san of line) {
      let child = parent.childrenIds.map((id) => nodes[id]!).find((c) => c.san === san);
      if (!child) {
        const played = tryMove(parent.fen, san)!;
        child = createNode({ id: `n${++n}`, san: played.san, fen: played.fen, parentId: parent.id });
        nodes[child.id] = child;
        parent.childrenIds.push(child.id);
      }
      parent = child;
    }
  }
  return file;
}

function rich(): CopenFile {
  const file = study(["e4", "e5", "Nf3", "Nc6", "Bb5"], ["e4", "c5"], ["d4"]);
  Object.assign(file.tree.nodes.n3!, {
    eval: 35,
    badge: "book",
    noteMd: "**Develop** and hit e5 — «ünïcode» 🐴",
    tags: ["Central Break", "Initiative"],
    arrows: [{ from: "f3", to: "e5", color: "#81b64c" }],
    highlights: [{ square: "e5", color: "red" }],
  });
  Object.assign(file.tree.nodes.n4!, { mate: -3, badge: "blunder", badgeManual: true });
  file.meta.changelog.push({ date: "2026-01-02", summary: "First version" });
  return file;
}

const frame = (payload: Uint8Array, flags = 0, version = 1) =>
  new Uint8Array([...strToU8("COPEN01"), version, flags, ...payload]);
const frameJson = (value: unknown) => frame(strToU8(JSON.stringify(value)));

function codeOf(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    if (error instanceof CopenError) return error.code;
    throw error;
  }
  return "no error";
}

describe("header", () => {
  it("writes the documented bytes", () => {
    const raw = encodeCopen(rich(), { gzip: false });
    expect([...raw.subarray(0, HEADER_LENGTH)]).toEqual([0x43, 0x4f, 0x50, 0x45, 0x4e, 0x30, 0x31, 1, 0]);
    expect(raw[HEADER_LENGTH]).toBe("{".charCodeAt(0));
    const zipped = encodeCopen(rich(), { gzip: true });
    expect(zipped[8]).toBe(1);
    expect([...zipped.subarray(9, 11)]).toEqual([0x1f, 0x8b]);
  });

  it("parses version and flags", () => {
    expect(parseHeader(encodeCopen(rich(), { gzip: true }))).toEqual({ version: 1, flags: 1, gzip: true });
    expect(parseHeader(encodeCopen(rich(), { gzip: false })).gzip).toBe(false);
  });

  it("rejects short files, wrong magic, other versions and unknown flags", () => {
    expect(codeOf(() => parseHeader(new Uint8Array(0)))).toBe("too-short");
    expect(codeOf(() => parseHeader(strToU8("COPEN01\x01")))).toBe("too-short");
    expect(codeOf(() => parseHeader(strToU8("COPEN02\x01\x00{}")))).toBe("bad-magic");
    expect(codeOf(() => parseHeader(frame(strToU8("{}"), 0, 2)))).toBe("unsupported-version");
    expect(codeOf(() => parseHeader(frame(strToU8("{}"), 0, 0)))).toBe("unsupported-version");
    expect(codeOf(() => parseHeader(frame(strToU8("{}"), 0b10)))).toBe("unknown-flags");
  });
});

describe("round trips", () => {
  it.each([true, false])("keeps every field (gzip: %s)", (gzip) => {
    const file = rich();
    expect(decodeCopen(encodeCopen(file, { gzip }))).toEqual(file);
  });

  it("decodes from a view into a larger buffer", () => {
    const bytes = encodeCopen(rich());
    const padded = new Uint8Array(bytes.length + 20);
    padded.set(bytes, 7);
    expect(decodeCopen(padded.subarray(7, 7 + bytes.length))).toEqual(rich());
  });

  it("is byte-for-byte deterministic", () => {
    expect(encodeCopen(rich())).toEqual(encodeCopen(rich()));
  });

  it("drops unknown keys, so engine lines cannot be saved", () => {
    const file = rich();
    Object.assign(file.tree.nodes.n1!, { pv: ["e7e5", "g1f3"] });
    expect(rawPayload(encodeCopen(file))).not.toContain("pv");
  });
});

describe("malformed payloads", () => {
  it("rejects bad JSON and bad UTF-8", () => {
    expect(codeOf(() => decodeCopen(frame(strToU8("{nope"))))).toBe("bad-json");
    expect(codeOf(() => decodeCopen(frame(new Uint8Array([0xff, 0xfe]))))).toBe("bad-json");
    expect(codeOf(() => decodeCopen(frame(new Uint8Array(0))))).toBe("bad-json");
  });

  it("rejects gzip that is fake, truncated or corrupted", () => {
    expect(codeOf(() => decodeCopen(frame(strToU8('{"not":"gzip, just json"}'), 1)))).toBe("bad-gzip");
    const good = encodeCopen(rich());
    expect(codeOf(() => decodeCopen(good.subarray(0, good.length - 5)))).toBe("bad-gzip");
    const flipped = good.slice();
    flipped[flipped.length - 6]! ^= 0xff;
    expect(codeOf(() => decodeCopen(flipped))).toBe("bad-gzip");
  });

  it("stops decompression bombs", () => {
    const bomb = gzipSync(new Uint8Array(MAX_PAYLOAD_BYTES + 1024));
    expect(codeOf(() => decodeCopen(frame(bomb, 1)))).toBe("too-large");
  });

  it("rejects values outside the schema", () => {
    const broken: ((f: any) => void)[] = [
      (f) => delete f.meta.title,
      (f) => (f.meta.side = "white"),
      (f) => (f.meta.updatedAt = "yesterday"),
      (f) => (f.meta.previewPlies = -1),
      (f) => (f.tree.nodes.n1.badge = "excellent"),
      (f) => (f.tree.nodes.n1.tags = ["Fork"]),
      (f) => (f.tree.nodes.n1.eval = "0.3"),
      (f) => (f.tree.nodes.n1.arrows = [{ from: "e2", to: "e9", color: "red" }]),
      (f) => (f.tree.nodes.n1.highlights = [{ square: "e4", color: 'red" onload="x' }]),
    ];
    for (const change of broken) {
      const file = rich();
      change(file);
      expect(codeOf(() => decodeCopen(frameJson(file))), change.toString()).toBe("bad-schema");
    }
    expect(codeOf(() => decodeCopen(frameJson(null)))).toBe("bad-schema");
  });

  it("rejects broken trees", () => {
    const broken: ((f: any) => void)[] = [
      (f) => (f.tree.rootId = "gone"),
      (f) => f.tree.nodes.n1.childrenIds.push("gone"),
      (f) => (f.tree.nodes.n2.parentId = "root"),
      (f) => (f.tree.nodes.n1.id = "n2"),
      (f) => f.tree.nodes.n1.childrenIds.push("n2"),
      (f) => f.tree.nodes.n5.childrenIds.push("n1"),
      (f) => (f.tree.nodes.root.childrenIds = []),
      (f) => (f.tree.nodes.root.parentId = "n1"),
    ];
    for (const change of broken) {
      const file = rich();
      change(file);
      expect(codeOf(() => decodeCopen(frameJson(file))), change.toString()).toBe("bad-schema");
    }
  });
});

describe("sounds", () => {
  const clip = { name: "Rook!", type: "audio/mpeg" as const, data: "SUQzBAAA" };

  it("keeps clips, and opens files made before sounds existed", () => {
    const file = rich();
    file.tree.nodes.n1!.sound = "own-abc123";
    file.tree.nodes.n2!.sound = "ding";
    file.sounds["own-abc123"] = clip;
    expect(openCopen(encodeCopen(file))).toEqual(file);
    const old: any = rich();
    delete old.sounds;
    for (const node of Object.values<any>(old.tree.nodes)) delete node.sound;
    expect(decodeCopen(frameJson(old))).toEqual(rich());
  });

  it("drops unused clips, including those cut from a preview", () => {
    const file = rich();
    file.tree.nodes.n5!.sound = "own-late";
    file.sounds = { "own-late": clip, "own-unused": clip };
    expect(Object.keys(pruneSounds(file).sounds)).toEqual(["own-late"]);
    expect(truncateToPlies(file, 2).sounds).toEqual({});
    expect(pruneSounds(rich()).sounds).toEqual({});
  });

  it("rejects clips that are not audio, not base64 or too big", () => {
    for (const bad of [{ type: "text/html" }, { data: "<script>" }, { data: "A".repeat(1_400_000) }, { name: "" }]) {
      const file: any = rich();
      file.sounds["own-x"] = { ...clip, ...bad };
      expect(codeOf(() => decodeCopen(frameJson(file)))).toBe("bad-schema");
    }
  });
});

describe("legality", () => {
  it("accepts legal trees and rejects illegal moves or altered positions", () => {
    expect(openCopen(encodeCopen(rich()))).toEqual(rich());
    const wrongMove = rich();
    wrongMove.tree.nodes.n1!.san = "e5";
    expect(codeOf(() => openCopen(encodeCopen(wrongMove)))).toBe("illegal-move");
    const wrongFen = rich();
    wrongFen.tree.nodes.n1!.fen = wrongFen.tree.nodes.root!.fen;
    expect(codeOf(() => openCopen(encodeCopen(wrongFen)))).toBe("illegal-move");
    const wrongStart = createCopen({}, "8/8/8/8/8/8/8/8 w - - 0 1");
    expect(codeOf(() => openCopen(encodeCopen(wrongStart)))).toBe("illegal-move");
  });
});

describe("truncateToPlies", () => {
  it("cuts every variation at the preview depth and stays valid", () => {
    const cut = truncateToPlies(rich(), 2);
    expect(subtree(cut.tree, "root").map((n) => n.san)).toEqual(["", "e4", "e5", "c5", "d4"]);
    expect(() => encodeCopen(cut)).not.toThrow();
    expect(Object.keys(truncateToPlies(rich(), 0).tree.nodes)).toEqual(["root"]);
    expect(truncateToPlies(rich(), 99)).toEqual(rich());
  });
});
