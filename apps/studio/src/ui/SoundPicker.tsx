import { EFFECTS, Icon, playEffect } from "@opening-studio/chess-ui";
import type { CopenFile, CopenNode } from "@opening-studio/copen-format";
import { addOwnSound, checkSound, forgetOwnSound, nameFromFile, SOUND_EXTENSIONS, useOwnSounds } from "../lib/own-sounds";
import { pickFiles } from "../lib/platform";
import { setNodeSound } from "../state";
import { attempt, Menu, notify, promptDialog } from "./dialogs";

const ADD = "add";

/** Gives a move a sound effect: a built-in one, or a clip the user adds. */
export function SoundPicker({ file, node }: { file: CopenFile; node: CopenNode }) {
  const device = useOwnSounds((s) => s.sounds);
  const own = { ...device, ...file.sounds };
  const chosen = node.sound;

  const choose = (id: string | null) => {
    setNodeSound(node.id, id, id ? own[id] : undefined);
    if (id) playEffect(id, own);
  };
  const add = async () => {
    const [picked] = await pickFiles("Sound", SOUND_EXTENSIONS);
    if (!picked) return;
    const type = await checkSound(picked);
    const name = await promptDialog({
      title: "Add my own sound",
      label: "Name",
      initial: nameFromFile(picked.name),
      action: "Add to this move",
      validate: (value) => (!value ? "Enter a name." : value.length > 60 ? "Keep the name under 60 characters." : null),
    });
    if (!name) return;
    const [id, sound] = await addOwnSound(name, type, picked.bytes);
    setNodeSound(node.id, id, sound);
    playEffect(id, { [id]: sound });
  };
  const ownChosen = chosen !== null && Object.hasOwn(device, chosen);

  return (
    <div className="sound-picker">
      <label>
        <Icon name="sound" size={17} />
        <span className="visually-hidden">Sound effect</span>
        <select value={chosen ?? ""} onChange={(event) => (event.target.value === ADD ? void attempt(add) : choose(event.target.value || null))}>
          <option value="">No sound effect</option>
          {EFFECTS.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
            </option>
          ))}
          {Object.keys(own).length > 0 && (
            <optgroup label="My sounds">
              {Object.entries(own).map(([id, sound]) => (
                <option key={id} value={id}>
                  {sound.name}
                </option>
              ))}
            </optgroup>
          )}
          <option value={ADD}>Add my own sound…</option>
        </select>
      </label>
      <button type="button" className="btn btn-quiet" disabled={!chosen} onClick={() => chosen && playEffect(chosen, own)}>
        Play
      </button>
      <Menu
        label="More sound options"
        className="btn btn-quiet btn-icon"
        items={[
          { label: "Add my own sound", onSelect: () => attempt(add) },
          {
            label: "Remove from my sounds",
            danger: true,
            disabled: !ownChosen,
            onSelect: () =>
              attempt(async () => {
                await forgetOwnSound(chosen!);
                notify("Removed from your list. Moves that already use it keep it.");
              }),
          },
        ]}
      >
        <Icon name="more" size={18} />
      </Menu>
    </div>
  );
}
