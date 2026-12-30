import { playMoveSound, type MoveSound } from "@opening-studio/chess-ui";
import { setMoveSound, SOUND_EXTENSIONS, useOwnSounds } from "../lib/own-sounds";
import { pickFiles } from "../lib/platform";
import { attempt, Modal } from "./dialogs";

const SOUNDS: [MoveSound, string][] = [
  ["move", "Move"],
  ["capture", "Capture"],
  ["castle", "Castling"],
  ["check", "Check"],
];

/** Lets the user swap any move sound for a file of their own. */
export function MoveSoundsDialog({ onClose }: { onClose: () => void }) {
  const moves = useOwnSounds((s) => s.moves);
  const choose = async (sound: MoveSound) => {
    const [file] = await pickFiles("Sound", SOUND_EXTENSIONS);
    if (!file) return;
    await setMoveSound(sound, file);
    await playMoveSound(sound);
  };
  return (
    <Modal title="Move sounds" onClose={onClose}>
      <div className="move-sounds">
        <p>Use your own sound files for the pieces. They stay on this computer, and play in Studio and in your Reels.</p>
        {SOUNDS.map(([sound, label]) => (
          <div key={sound} className="move-sound-row">
            <strong>{label}</strong>
            <span>{moves[sound]?.name ?? "Real wood"}</span>
            <button type="button" className="btn btn-quiet" aria-label={`Play ${label}`} onClick={() => void playMoveSound(sound)}>
              Play
            </button>
            <button type="button" className="btn" aria-label={`Choose a file for ${label}`} onClick={() => attempt(() => choose(sound))}>
              Choose file
            </button>
            <button
              type="button"
              className="btn btn-quiet"
              aria-label={`Reset ${label}`}
              disabled={!moves[sound]}
              onClick={() => attempt(() => setMoveSound(sound, null))}
            >
              Reset
            </button>
          </div>
        ))}
        <footer>
          <button type="button" className="btn btn-primary" data-autofocus onClick={onClose}>
            Done
          </button>
        </footer>
      </div>
    </Modal>
  );
}
