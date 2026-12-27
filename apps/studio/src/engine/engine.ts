import type { Score } from "@opening-studio/chess-ui";
import type { Analysis } from "./classify";
import { parseInfo, type EngineInfo } from "./uci";

export const ENGINE_DEPTH = 16;
const MOVE_TIME_MS = 2500;

interface Job {
  fen: string;
  onProgress?: (score: Score, depth: number) => void;
  resolve: (result: Analysis | null) => void;
  infos: Map<number, EngineInfo>;
  cancelled: boolean;
}

/** One Stockfish worker, one search at a time. Results are remembered per position for the session. */
export class Engine {
  private worker: Worker | null = null;
  private ready: Promise<void> | null = null;
  private active: Job | null = null;
  private queue: Job[] = [];
  private readonly cache = new Map<string, Analysis>();
  private onReady: (() => void) | null = null;

  constructor(private readonly url: string) {}

  /** Resolves to null when cancelled. Rejects when the engine cannot start. */
  async analyse(fen: string, onProgress?: Job["onProgress"]): Promise<Analysis | null> {
    const cached = this.cache.get(fen);
    if (cached) return cached;
    await this.start();
    return new Promise((resolve) => {
      this.queue.push({ fen, onProgress, resolve, infos: new Map(), cancelled: false });
      this.pump();
    });
  }

  /** Drops queued searches and stops the current one. */
  cancel(): void {
    for (const job of this.queue.splice(0)) job.resolve(null);
    if (this.active && !this.active.cancelled) {
      this.active.cancelled = true;
      this.active.resolve(null);
      this.send("stop");
    }
  }

  private start(): Promise<void> {
    this.ready ??= new Promise<void>((resolve, reject) => {
      const worker = new Worker(this.url);
      this.worker = worker;
      this.onReady = resolve;
      worker.onmessage = (event: MessageEvent) => {
        for (const line of String(event.data).split("\n")) this.receive(line);
      };
      worker.onerror = (event) => {
        worker.terminate();
        this.ready = null;
        for (const job of [this.active, ...this.queue.splice(0)]) job?.resolve(null);
        this.active = null;
        reject(new Error(event.message || "The engine could not start."));
      };
      this.send("uci");
      this.send("setoption name MultiPV value 2");
      this.send("setoption name Hash value 32");
      this.send("isready");
    });
    return this.ready;
  }

  private send(command: string): void {
    this.worker?.postMessage(command);
  }

  private pump(): void {
    if (this.active) return;
    const job = this.queue.shift();
    if (!job) return;
    this.active = job;
    this.send(`position fen ${job.fen}`);
    this.send(`go depth ${ENGINE_DEPTH} movetime ${MOVE_TIME_MS}`);
  }

  private receive(line: string): void {
    if (line === "readyok") {
      this.onReady?.();
      return;
    }
    const job = this.active;
    if (!job) return;
    if (line.startsWith("info ") && !job.cancelled) {
      const info = parseInfo(line, job.fen.split(" ")[1] === "w");
      if (!info) return;
      job.infos.set(info.rank, info);
      if (info.rank === 1 && info.depth >= 6) job.onProgress?.(info.score, info.depth);
    } else if (line.startsWith("bestmove")) {
      this.active = null;
      if (!job.cancelled) {
        const best = job.infos.get(1);
        const result = best && {
          score: best.score,
          depth: best.depth,
          bestMove: best.firstMove,
          second: job.infos.get(2)?.score ?? null,
        };
        if (result) this.cache.set(job.fen, result);
        job.resolve(result ?? null);
      }
      this.pump();
    }
  }
}
