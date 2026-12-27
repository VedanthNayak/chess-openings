/** Short wooden knocks, synthesised so there are no audio files to load or license. */
let context: AudioContext | null = null;
const outputs = new Set<AudioNode>();

export function audioContext(): AudioContext {
  context ??= new AudioContext();
  if (context.state === "suspended") void context.resume();
  return context;
}

/** Also sends move sounds to `node`, for example into a recording. Returns a function that stops it. */
export function tapSounds(node: AudioNode): () => void {
  outputs.add(node);
  return () => outputs.delete(node);
}

function knock(at: number, pitch: number, gain: number, brightness: number): void {
  const ctx = audioContext();
  const start = ctx.currentTime + at;
  const out = ctx.createGain();
  out.gain.setValueAtTime(gain, start);
  out.gain.exponentialRampToValueAtTime(0.0008, start + 0.09);

  const body = ctx.createOscillator();
  body.frequency.setValueAtTime(pitch, start);
  body.frequency.exponentialRampToValueAtTime(pitch * 0.55, start + 0.07);
  body.connect(out);

  const noise = ctx.createBufferSource();
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 0.03, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3;
  noise.buffer = buffer;
  const tone = ctx.createBiquadFilter();
  tone.type = "bandpass";
  tone.frequency.value = brightness;
  tone.Q.value = 0.9;
  noise.connect(tone).connect(out);

  out.connect(ctx.destination);
  for (const node of outputs) out.connect(node);
  body.start(start);
  body.stop(start + 0.1);
  noise.start(start);
}

export function playMoveSound(captured: boolean): void {
  if (captured) {
    knock(0, 260, 0.2, 2600);
    knock(0.035, 190, 0.26, 1500);
  } else knock(0, 210, 0.24, 1400);
}
