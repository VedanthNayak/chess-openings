import { expect, it } from "vitest";
import { renderSound, soundOf, type MoveSound } from "../src/lib/sound";

const RATE = 48000;
const seconds = (samples: Float32Array) => {
  let last = 0;
  samples.forEach((v, i) => Math.abs(v) > 0.02 && (last = i));
  return last / RATE;
};

it("picks the sound from the move", () => {
  const cases: [string, MoveSound][] = [
    ["e4", "move"], ["exd5", "capture"], ["O-O", "castle"], ["O-O-O", "castle"],
    ["Qxf7+", "check"], ["O-O+", "check"], ["e8=Q+", "check"], ["Qxf7#", "mate"],
  ];
  for (const [san, sound] of cases) expect(soundOf(san), san).toBe(sound);
});

it("keeps moves short and sharp, and makes a check ring longer", () => {
  for (const style of ["snappy", "wooden", "soft"] as const) {
    const move = renderSound("move", style, RATE);
    const peakAt = move.reduce((best, v, i) => (Math.abs(v) > Math.abs(move[best]!) ? i : best), 0) / RATE;
    expect(peakAt).toBeLessThan(0.004);
    expect(seconds(move)).toBeLessThan(0.09);
    expect(seconds(renderSound("check", style, RATE))).toBeGreaterThan(seconds(move) * 1.8);
    for (const sound of ["move", "capture", "castle", "check", "mate"] as const) {
      const samples = renderSound(sound, style, RATE);
      expect(Math.max(...samples.map(Math.abs))).toBeCloseTo(0.6, 2);
      expect(Math.abs(samples.at(-1)!)).toBeLessThan(0.01);
    }
  }
});
