import { decodeSound } from "@opening-studio/chess-ui";
import { MAX_SOUND_BYTES, type OwnSound } from "@opening-studio/copen-format";
import { create } from "zustand";
import { handleStore } from "./library";
import type { PickedFile } from "./platform";

/** Clips the user has added, remembered on this device so they can be used in any study. */
export const useOwnSounds = create<{ sounds: Record<string, OwnSound> }>()(() => ({ sounds: {} }));

const KEY = "own-sounds";
const MAX_SECONDS = 15;
const TYPES: Record<string, OwnSound["type"]> = {
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  m4a: "audio/mp4",
  mp4: "audio/mp4",
  webm: "audio/webm",
};
export const SOUND_EXTENSIONS = Object.keys(TYPES);

export async function loadOwnSounds(): Promise<void> {
  const sounds = await handleStore<Record<string, OwnSound> | undefined>("readonly", (s) => s.get(KEY)).catch(() => undefined);
  if (sounds) useOwnSounds.setState({ sounds });
}

const store = async (sounds: Record<string, OwnSound>) => {
  useOwnSounds.setState({ sounds });
  await handleStore("readwrite", (s) => s.put(sounds, KEY));
};

export const nameFromFile = (file: string) =>
  file
    .replace(/\.[^.]+$/, "")
    .replace(/[-_]+/g, " ")
    .trim()
    .slice(0, 60) || "My sound";

/** Refuses anything that would not play, or that would make a study needlessly heavy to send. */
export async function checkSound(file: PickedFile): Promise<OwnSound["type"]> {
  const type = TYPES[file.name.split(".").at(-1)!.toLowerCase()];
  if (!type) throw new Error("Choose an MP3, WAV, OGG, M4A or WebM sound.");
  if (file.bytes.length > MAX_SOUND_BYTES) throw new Error("That sound is over 1 MB. Trim it or save it as an MP3 first.");
  const buffer = await decodeSound(file.bytes).catch(() => {
    throw new Error("That file could not be played as a sound.");
  });
  if (buffer.duration > MAX_SECONDS) throw new Error(`That sound is longer than ${MAX_SECONDS} seconds. Trim it first.`);
  return type;
}

/** The id comes from the clip itself, so adding the same one twice does not make a copy. */
export async function addOwnSound(name: string, type: OwnSound["type"], bytes: Uint8Array): Promise<[string, OwnSound]> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes.slice()));
  const id = `own-${[...digest.subarray(0, 8)].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  const sound: OwnSound = { name, type, data: btoa(binary) };
  await store({ ...useOwnSounds.getState().sounds, [id]: sound });
  return [id, sound];
}

export async function forgetOwnSound(id: string): Promise<void> {
  const { [id]: _, ...rest } = useOwnSounds.getState().sounds;
  await store(rest);
}
