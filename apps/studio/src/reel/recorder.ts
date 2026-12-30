import fixWebmDuration from "fix-webm-duration";
import { audioContext, tapSounds } from "@opening-studio/chess-ui";

export const REEL_FPS = 60;

export interface RecordingFormat {
  label: string;
  mime: string;
  extension: "webm" | "mp4";
}

const pickMime = (candidates: string[]) =>
  typeof MediaRecorder === "undefined" ? undefined : candidates.find((mime) => MediaRecorder.isTypeSupported(mime));

/**
 * What this browser can record. MP4 first where available: Instagram takes it, and most computers
 * encode it in hardware, which is what keeps 60 frames a second smooth.
 */
export function recordingFormats(): RecordingFormat[] {
  const webm = pickMime([
    "video/webm;codecs=avc1.64002A,opus",
    "video/webm;codecs=h264,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
  ]);
  // Level 4.2 (the "2A") is what 1080 by 1920 at 60 frames needs. Only with AAC sound: some browsers put Opus in MP4, which many apps refuse.
  const mp4 = pickMime([
    "video/mp4;codecs=avc1.64002A,mp4a.40.2",
    "video/mp4;codecs=avc1.4D002A,mp4a.40.2",
    "video/mp4;codecs=avc1.640028,mp4a.40.2",
  ]);
  return [
    ...(mp4 ? [{ label: "MP4", mime: mp4, extension: "mp4" as const }] : []),
    ...(webm ? [{ label: "WebM", mime: webm, extension: "webm" as const }] : []),
  ];
}

export async function listMicrophones(): Promise<MediaDeviceInfo[]> {
  const devices = (await navigator.mediaDevices?.enumerateDevices()) ?? [];
  return devices.filter((d) => d.kind === "audioinput" && d.deviceId);
}

/**
 * Microphone and move sounds, mixed into one track. The recorder only sees the mix, so the
 * microphone can be muted or swapped in the middle of a take.
 */
export class AudioMix {
  private readonly ctx = audioContext();
  private readonly gain = this.ctx.createGain();
  private readonly analyser = this.ctx.createAnalyser();
  private readonly output = this.ctx.createMediaStreamDestination();
  private readonly samples = new Float32Array(1024);
  private readonly untap = tapSounds(this.output);
  private source: MediaStreamAudioSourceNode | null = null;
  private stream: MediaStream | null = null;

  constructor() {
    this.analyser.fftSize = 1024;
    this.gain.connect(this.analyser);
    this.gain.connect(this.output);
  }

  get track(): MediaStreamTrack {
    return this.output.stream.getAudioTracks()[0]!;
  }

  /** Switches microphone, or turns it off with null. Returns the device actually in use. */
  async use(deviceId: string | "default" | null): Promise<string | null> {
    const stream =
      deviceId === null
        ? null
        : await navigator.mediaDevices.getUserMedia({
            audio: {
              ...(deviceId === "default" ? {} : { deviceId: { exact: deviceId } }),
              echoCancellation: false,
              noiseSuppression: true,
              autoGainControl: true,
            },
          });
    this.release();
    if (!stream) return null;
    this.stream = stream;
    this.source = this.ctx.createMediaStreamSource(stream);
    this.source.connect(this.gain);
    return stream.getAudioTracks()[0]?.getSettings().deviceId ?? "default";
  }

  setMuted(muted: boolean): void {
    this.gain.gain.value = muted ? 0 : 1;
  }

  /** Current loudness from 0 to 1, on a decibel scale from -60 to 0. */
  level(): number {
    this.analyser.getFloatTimeDomainData(this.samples);
    let sum = 0;
    for (const sample of this.samples) sum += sample * sample;
    const db = 20 * Math.log10(Math.sqrt(sum / this.samples.length) || 1e-9);
    return Math.min(1, Math.max(0, (db + 60) / 60));
  }

  private release(): void {
    this.source?.disconnect();
    this.stream?.getTracks().forEach((track) => track.stop());
    this.source = this.stream = null;
  }

  dispose(): void {
    this.release();
    this.untap();
    this.gain.disconnect();
  }
}

export interface Recording {
  startedAt: number;
  stop: () => Promise<Blob>;
}

export function startRecording(canvas: HTMLCanvasElement, audio: MediaStreamTrack, format: RecordingFormat): Recording {
  const video = canvas.captureStream(REEL_FPS);
  const recorder = new MediaRecorder(new MediaStream([...video.getVideoTracks(), audio]), {
    mimeType: format.mime,
    videoBitsPerSecond: 16_000_000,
    audioBitsPerSecond: 160_000,
  });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (event) => event.data.size && chunks.push(event.data);
  const finished = new Promise<void>((resolve) => {
    recorder.onstop = () => resolve();
  });
  // One-second slices keep a long take recoverable if the encoder stops early.
  recorder.start(1000);
  const startedAt = performance.now();

  return {
    startedAt,
    async stop() {
      const duration = performance.now() - startedAt;
      if (recorder.state !== "inactive") recorder.stop();
      await finished;
      // Only the canvas track: the audio track belongs to the mix and is used again for the next take.
      video.getTracks().forEach((track) => track.stop());
      const blob = new Blob(chunks, { type: format.mime.split(";")[0] });
      // Browsers write WebM without a length, which leaves players and editors unable to seek.
      return format.extension === "webm" ? fixWebmDuration(blob, duration, { logger: false }) : blob;
    },
  };
}
