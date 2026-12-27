import { Gunzip, gzipSync, strFromU8, strToU8 } from "fflate";
import { copenSchema, type CopenFile } from "./schema";

export const MAGIC = "COPEN01";
export const FORMAT_VERSION = 1;
export const FLAG_GZIP = 0b0000_0001;
export const HEADER_LENGTH = 9;
export const COPEN_MIME = "application/x-copen";

/** Files are opened from strangers, so a tiny gzip must not be able to expand without limit. */
export const MAX_PAYLOAD_BYTES = 64 * 1024 * 1024;

export type CopenErrorCode =
  | "too-short"
  | "bad-magic"
  | "unsupported-version"
  | "unknown-flags"
  | "bad-gzip"
  | "too-large"
  | "bad-json"
  | "bad-schema"
  | "illegal-move";

export class CopenError extends Error {
  readonly code: CopenErrorCode;
  constructor(code: CopenErrorCode, message: string) {
    super(message);
    this.name = "CopenError";
    this.code = code;
  }
}

export interface CopenHeader {
  version: number;
  flags: number;
  gzip: boolean;
}

export function parseHeader(bytes: Uint8Array): CopenHeader {
  if (bytes.length < HEADER_LENGTH) {
    throw new CopenError("too-short", "This file is too short to be a .copen file.");
  }
  for (let i = 0; i < MAGIC.length; i++) {
    if (bytes[i] !== MAGIC.charCodeAt(i)) {
      throw new CopenError("bad-magic", "This is not a .copen file.");
    }
  }
  const version = bytes[7]!;
  if (version !== FORMAT_VERSION) {
    throw new CopenError(
      "unsupported-version",
      `This file uses .copen version ${version}. This app reads version ${FORMAT_VERSION}.`,
    );
  }
  const flags = bytes[8]!;
  if (flags & ~FLAG_GZIP) {
    throw new CopenError("unknown-flags", "This file uses .copen features this app does not know.");
  }
  return { version, flags, gzip: (flags & FLAG_GZIP) !== 0 };
}

export function validateCopen(value: unknown): CopenFile {
  const result = copenSchema.safeParse(value);
  if (result.success) return result.data;
  const issue = result.error.issues[0]!;
  const where = issue.path.map(String).join(".") || "file";
  throw new CopenError("bad-schema", `The file contents are not valid (${where}: ${issue.message}).`);
}

export function encodeCopen(file: CopenFile, options: { gzip?: boolean } = {}): Uint8Array {
  const gzip = options.gzip ?? true;
  const json = strToU8(JSON.stringify(validateCopen(file)));
  // A fixed mtime keeps the same study byte-identical across saves.
  const payload = gzip ? gzipSync(json, { level: 9, mtime: 0 }) : json;
  const out = new Uint8Array(HEADER_LENGTH + payload.length);
  for (let i = 0; i < MAGIC.length; i++) out[i] = MAGIC.charCodeAt(i);
  out[7] = FORMAT_VERSION;
  out[8] = gzip ? FLAG_GZIP : 0;
  out.set(payload, HEADER_LENGTH);
  return out;
}

export function decodeCopen(bytes: Uint8Array): CopenFile {
  const { gzip } = parseHeader(bytes);
  const payload = bytes.subarray(HEADER_LENGTH);
  const json = gzip ? gunzipChecked(payload) : payload;
  if (json.length > MAX_PAYLOAD_BYTES) throw tooLarge();

  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(json));
  } catch {
    throw new CopenError("bad-json", "The file is damaged: its contents are not readable.");
  }
  return validateCopen(value);
}

const tooLarge = () => new CopenError("too-large", "This file expands to more than 64 MB and was not opened.");
const badGzip = () => new CopenError("bad-gzip", "The file is damaged: its compressed contents are incomplete or corrupt.");

/** fflate does not verify the gzip trailer, so length and CRC are checked here. */
function gunzipChecked(data: Uint8Array): Uint8Array {
  if (data.length < 18) throw badGzip();
  const chunks: Uint8Array[] = [];
  let total = 0;
  const stream = new Gunzip((chunk) => {
    total += chunk.length;
    if (total > MAX_PAYLOAD_BYTES) throw tooLarge();
    chunks.push(chunk);
  });
  try {
    // Feeding small slices lets the size limit stop the work early.
    const step = 64 * 1024;
    for (let i = 0; i < data.length; i += step) {
      stream.push(data.subarray(i, i + step), i + step >= data.length);
    }
  } catch (error) {
    throw error instanceof CopenError ? error : badGzip();
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  const trailer = new DataView(data.buffer, data.byteOffset + data.length - 8, 8);
  if (trailer.getUint32(0, true) !== crc32(out) || trailer.getUint32(4, true) !== total) throw badGzip();
  return out;
}

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});

function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Reads the header and raw JSON without validating it. For debugging and tests. */
export function rawPayload(bytes: Uint8Array): string {
  const { gzip } = parseHeader(bytes);
  const payload = bytes.subarray(HEADER_LENGTH);
  return strFromU8(gzip ? gunzipChecked(payload) : payload);
}
