import { expect, it } from "vitest";
import { EFFECTS, soundOf, type MoveSound } from "../src/sound";

it("picks the sound from the move", () => {
  const cases: [string, MoveSound][] = [
    ["e4", "move"], ["Nbd7", "move"], ["exd5", "capture"], ["O-O", "castle"], ["O-O-O", "castle"],
    ["Qxf7+", "check"], ["O-O+", "check"], ["e8=Q+", "check"], ["Qxf7#", "check"],
  ];
  for (const [san, sound] of cases) expect(soundOf(san), san).toBe(sound);
});

it("offers the chosen effects", () => {
  expect(EFFECTS.map((e) => e.name)).toEqual(["Ding", "Elevator ding", "Chime", "Movie hit"]);
});
