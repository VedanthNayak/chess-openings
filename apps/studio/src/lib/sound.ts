/**
 * Move sounds, computed when first needed: no audio files to load or license. Each sound is a few
 * very short ringing tones and a click, which is what a piece landing on a board is made of.
 */
export type SoundStyle = "snappy" | "wooden" | "soft" | "off";
export type MoveSound = "move" | "capture" | "castle" | "check" | "mate";

interface Hit {
  /** Seconds from the start of the sound. */
  at: number;
  gain: number;
  /** Multiplies the pitch of the style's tones. */
  pitch: number;
}
interface Style {
  /** Frequency in Hz, loudness, and how long until it fades to about a third, in seconds. */
  tones: [hz: number, gain: number, fade: number][];
  click: number;
  clickFade: number;
  /** Bell-like tones that mark a check, so it is never mistaken for an ordinary move. */
  bell: number[];
}

const STYLES: Record<Exclude<SoundStyle, "off">, Style> = {
  snappy: {
    tones: [[420, 0.5, 0.012], [1180, 0.75, 0.009], [2150, 0.45, 0.006], [3400, 0.2, 0.004]],
    click: 0.55,
    clickFade: 0.0016,
    bell: [1320, 1980],
  },
  wooden: {
    tones: [[190, 0.8, 0.022], [510, 0.6, 0.014], [940, 0.3, 0.008]],
    click: 0.25,
    clickFade: 0.003,
    bell: [880, 1320],
  },
  soft: {
    tones: [[320, 0.7, 0.016], [640, 0.25, 0.01]],
    click: 0.08,
    clickFade: 0.002,
    bell: [990, 1485],
  },
};

const HITS: Record<MoveSound, Hit[]> = {
  move: [{ at: 0, gain: 1, pitch: 1 }],
  // Piece on piece, then piece on board.
  capture: [{ at: 0, gain: 1, pitch: 1.35 }, { at: 0.032, gain: 0.9, pitch: 0.82 }],
  // King, then rook.
  castle: [{ at: 0, gain: 0.9, pitch: 1 }, { at: 0.095, gain: 1, pitch: 0.9 }],
  check: [{ at: 0, gain: 1, pitch: 1.1 }],
  mate: [{ at: 0, gain: 1, pitch: 0.85 }],
};
const BELL_NOTES: Partial<Record<MoveSound, { at: number; pitch: number; fade: number }[]>> = {
  check: [{ at: 0.012, pitch: 1, fade: 0.055 }],
  mate: [{ at: 0.012, pitch: 1, fade: 0.09 }, { at: 0.12, pitch: 0.75, fade: 0.16 }],
};

export function renderSound(sound: MoveSound, styleName: Exclude<SoundStyle, "off">, rate: number): Float32Array<ArrayBuffer> {
  const style = STYLES[styleName];
  const bells = BELL_NOTES[sound] ?? [];
  const out = new Float32Array(Math.ceil(rate * (sound === "mate" ? 0.75 : sound === "check" ? 0.32 : 0.2)));
  const add = (at: number, wave: (t: number) => number) => {
    for (let i = Math.round(at * rate), t = 0; i < out.length; i++, t += 1 / rate) out[i]! += wave(t);
  };
  // Half a millisecond of attack: sharp to the ear, without the pop of a hard edge.
  const attack = (t: number) => Math.min(1, t / 0.0005);
  let seed = 1;
  const noise = () => ((seed = (seed * 16807) % 2147483647) / 1073741823.5) - 1;

  for (const hit of HITS[sound]) {
    for (const [hz, gain, fade] of style.tones) {
      add(hit.at, (t) => hit.gain * gain * attack(t) * Math.exp(-t / fade) * Math.sin(2 * Math.PI * hz * hit.pitch * t));
    }
    add(hit.at, (t) => hit.gain * style.click * Math.exp(-t / style.clickFade) * noise());
  }
  for (const note of bells) {
    style.bell.forEach((hz, i) =>
      add(note.at, (t) => (0.42 / (i + 1)) * attack(t) * Math.exp(-t / note.fade) * Math.sin(2 * Math.PI * hz * note.pitch * t)),
    );
  }
  const peak = out.reduce((max, v) => Math.max(max, Math.abs(v)), 0);
  return out.map((v) => (v / peak) * 0.6);
}

/** Which sound a move makes, read from its notation. */
export function soundOf(san: string): MoveSound {
  if (san.endsWith("#")) return "mate";
  if (san.endsWith("+")) return "check";
  if (san.startsWith("O-O")) return "castle";
  return san.includes("x") ? "capture" : "move";
}

let context: AudioContext | null = null;
const outputs = new Set<AudioNode>();
const buffers = new Map<string, AudioBuffer>();

export function audioContext(): AudioContext {
  context ??= new AudioContext({ latencyHint: "interactive" });
  if (context.state === "suspended") void context.resume();
  return context;
}

/** Also sends move sounds to `node`, for example into a recording. Returns a function that stops it. */
export function tapSounds(node: AudioNode): () => void {
  outputs.add(node);
  return () => outputs.delete(node);
}

export function playSound(sound: MoveSound, style: SoundStyle): void {
  if (style === "off") return;
  const ctx = audioContext();
  const key = `${style}:${sound}`;
  let buffer = buffers.get(key);
  if (!buffer) {
    const samples = renderSound(sound, style, ctx.sampleRate);
    buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
    buffer.copyToChannel(samples, 0);
    buffers.set(key, buffer);
  }
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.connect(ctx.destination);
  for (const node of outputs) source.connect(node);
  source.start();
}
