import type { CopenFile } from "@opening-studio/copen-format";
import { EFFECT_AUDIO, MOVE_AUDIO } from "./sound-data";

export type MoveSound = keyof typeof MOVE_AUDIO;

/** Effects that come with the app, for special moves. */
export const EFFECTS = Object.entries(EFFECT_AUDIO).map(([id, { name }]) => ({ id, name }));

/** Which sound a move makes, read from its notation. */
export function soundOf(san: string): MoveSound {
  if (/[+#]$/.test(san)) return "check";
  if (san.startsWith("O-O")) return "castle";
  return san.includes("x") ? "capture" : "move";
}

/** Replacements for the recorded move sounds, chosen on this device. */
let replacements: Partial<Record<MoveSound, string>> = {};
export function replaceMoveSounds(sounds: Partial<Record<MoveSound, string>>): void {
  replacements = sounds;
}
const moveAudio = (sound: MoveSound) => replacements[sound] ?? MOVE_AUDIO[sound];

export async function playMoveSound(sound: MoveSound): Promise<void> {
  const buffer = await bufferFor(moveAudio(sound));
  if (buffer) start(buffer);
}

const bytesOf = (base64: string) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));

/** Throws when the browser cannot play the clip. */
export function decodeSound(bytes: Uint8Array): Promise<AudioBuffer> {
  // An offline context can decode before the first click, when a live one is not allowed to run yet.
  return new OfflineAudioContext(1, 1, 44100).decodeAudioData(bytes.slice().buffer);
}

const decoded = new Map<string, Promise<AudioBuffer | null>>();
function bufferFor(base64: string): Promise<AudioBuffer | null> {
  let buffer = decoded.get(base64);
  if (!buffer) {
    buffer = decodeSound(bytesOf(base64)).catch(() => null);
    decoded.set(base64, buffer);
  }
  return buffer;
}

let context: AudioContext | null = null;
const outputs = new Set<AudioNode>();
let effect: AudioBufferSourceNode | null = null;
/** Counts moves, so an effect that finishes loading after the next move stays silent. */
let turn = 0;

export function audioContext(): AudioContext {
  context ??= new AudioContext({ latencyHint: "interactive" });
  if (context.state === "suspended") void context.resume();
  return context;
}

/** Also sends sounds to `node`, for example into a recording. Returns a function that stops it. */
export function tapSounds(node: AudioNode): () => void {
  outputs.add(node);
  return () => outputs.delete(node);
}

/** Decodes the built-in sounds ahead of time, so the first move is not late. */
export function preloadSounds(): void {
  for (const sound of Object.keys(MOVE_AUDIO) as MoveSound[]) void bufferFor(moveAudio(sound));
  for (const { data } of Object.values(EFFECT_AUDIO)) void bufferFor(data);
}

function start(buffer: AudioBuffer, delay = 0): AudioBufferSourceNode {
  const ctx = audioContext();
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.connect(ctx.destination);
  for (const node of outputs) source.connect(node);
  source.start(ctx.currentTime + delay);
  return source;
}

export function stopEffect(): void {
  turn++;
  effect?.stop();
  effect = null;
}

const audioOf = (id: string, own: CopenFile["sounds"]): string | undefined =>
  Object.hasOwn(own, id) ? own[id]!.data : Object.hasOwn(EFFECT_AUDIO, id) ? EFFECT_AUDIO[id as "ding"].data : undefined;

/** Plays an effect, cutting off the one before. Unknown ids are silent. */
export function playEffect(id: string, own: CopenFile["sounds"], delay = 0): void {
  stopEffect();
  const data = audioOf(id, own);
  const mine = turn;
  if (!data) return;
  void bufferFor(data).then((buffer) => {
    if (buffer && mine === turn) effect = start(buffer, delay);
  });
}

/** The sound of arriving at a move: the piece, then the effect the author gave it. */
export function playArrival(
  file: CopenFile,
  id: string,
  options: { moves: boolean; effects: boolean },
): void {
  stopEffect();
  const node = file.tree.nodes[id];
  if (!node?.san) return;
  if (options.moves) void playMoveSound(soundOf(node.san));
  if (options.effects && node.sound) playEffect(node.sound, file.sounds, options.moves ? 0.09 : 0);
}
