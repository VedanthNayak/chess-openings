import { BADGE_IMAGES, BADGE_INFO, Icon, Markdown, MoveTree, SideChip, Splitter, studyLine, usePanelSize } from "@opening-studio/chess-ui";
import { BADGES, KEY_IDEA_TAGS, moveLabel, subtree, type Badge, type CopenFile, type CopenNode, type KeyIdeaTag } from "@opening-studio/copen-format";
import { useCallback, useRef, useState, type FormEvent } from "react";
import { editDetails } from "../actions";
import { deleteSubtree, isMainline, promoteToMainline, reorderSibling } from "../lib/tree-edit";
import { edit, editNode, goTo, playMove, useActiveTab, useSettings, type Tab } from "../state";
import { attempt, Modal, openDialog } from "./dialogs";
import { SoundPicker } from "./SoundPicker";

export function SidePanel({ tab, onResize }: { tab: Tab; onResize: (width: number | null) => void }) {
  const panel = useRef<HTMLElement>(null);
  const notes = useRef<HTMLDivElement>(null);
  const [notesHeight, setNotesHeight] = usePanelSize("studio-notes");
  const { meta, tree } = tab.file;
  const node = tree.nodes[tab.currentId]!;
  const select = useCallback((id: string) => goTo(id), []);
  const where = studyLine(meta);
  return (
    <aside className="side" ref={panel}>
      <Splitter target={panel} axis="x" after min={300} max={() => window.innerWidth * 0.55} label="Resize the moves and notes" onResize={onResize} />
      <header className="study-head">
        <button type="button" title="Edit study details" onClick={() => attempt(editDetails)}>
          <h1>{meta.title || "Untitled study"}</h1>
          <span className="study-sub">
            <SideChip side={meta.side} />
            {where && <span>{where}</span>}
          </span>
        </button>
      </header>
      <div className="tree-scroll">
        <MoveTree tree={tree} currentId={tab.currentId} onSelect={select} />
      </div>
      <TypeMove />
      <VariationBar tab={tab} />
      <Splitter target={notes} axis="y" after min={150} max={() => window.innerHeight - 330} label="Resize the note" onResize={setNotesHeight} />
      <div className="notes-slot" ref={notes} style={notesHeight ? { flexBasis: notesHeight } : undefined}>
        <NodePanel file={tab.file} node={node} />
      </div>
    </aside>
  );
}

function TypeMove() {
  const [text, setText] = useState("");
  const [bad, setBad] = useState(false);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!text.trim()) return;
    if (playMove(text.trim())) setText("");
    else setBad(true);
  };
  return (
    <form className="type-move" onSubmit={submit}>
      <input
        value={text}
        aria-label="Type a move"
        aria-invalid={bad || undefined}
        placeholder="Type a move, such as Nf3"
        autoComplete="off"
        spellCheck={false}
        onChange={(event) => {
          setText(event.target.value);
          setBad(false);
        }}
      />
      {bad && <span role="alert">Not legal here</span>}
    </form>
  );
}

function VariationBar({ tab }: { tab: Tab }) {
  const { file, currentId } = tab;
  const node = file.tree.nodes[currentId]!;
  const siblings = node.parentId ? file.tree.nodes[node.parentId]!.childrenIds : [];
  const index = siblings.indexOf(currentId);
  const count = node.parentId ? subtree(file.tree, currentId).length : 0;
  return (
    <div className="variation-bar" role="toolbar" aria-label="Variation">
      <button
        type="button"
        className="btn btn-quiet"
        disabled={isMainline(file, currentId)}
        title="Make this line the main line"
        onClick={() => edit((t) => ({ file: promoteToMainline(t.file, currentId) }))}
      >
        <Icon name="promote" size={16} /> Make main line
      </button>
      <button
        type="button"
        className="btn btn-quiet btn-icon"
        disabled={index <= 0}
        aria-label="Move variation up"
        title="Move variation up"
        onClick={() => edit((t) => ({ file: reorderSibling(t.file, currentId, -1) }))}
      >
        <Icon name="up" size={16} />
      </button>
      <button
        type="button"
        className="btn btn-quiet btn-icon"
        disabled={index < 0 || index === siblings.length - 1}
        aria-label="Move variation down"
        title="Move variation down"
        onClick={() => edit((t) => ({ file: reorderSibling(t.file, currentId, 1) }))}
      >
        <Icon name="down" size={16} />
      </button>
      <button
        type="button"
        className="btn btn-quiet"
        disabled={!node.parentId}
        title="Delete this move and everything after it. Undo brings it back."
        onClick={() => edit((t) => ({ file: deleteSubtree(t.file, currentId), currentId: node.parentId! }))}
      >
        <Icon name="trash" size={16} /> {count > 1 ? `Delete ${count} moves` : "Delete move"}
      </button>
    </div>
  );
}

function NodePanel({ file, node }: { file: CopenFile; node: CopenNode }) {
  const label = moveLabel(node) || "Starting position";
  return (
    <section className="node-panel" aria-label={`Notes for ${label}`}>
      <div className="node-head">
        <h2>
          {label}
          {node.badge && <img src={BADGE_IMAGES[node.badge]} alt="" width={20} height={20} />}
        </h2>
        {node.parentId && <BadgePicker node={node} />}
      </div>
      <TagToggles node={node} />
      {node.parentId && <SoundPicker file={file} node={node} />}
      <NoteEditor node={node} docked />
    </section>
  );
}

function BadgePicker({ node }: { node: CopenNode }) {
  const choose = (value: string) => {
    if (value === "auto") editNode(node.id, { badge: null, badgeManual: false });
    else editNode(node.id, { badge: value === "none" ? null : (value as Badge), badgeManual: true });
  };
  const automatic = node.badge && !node.badgeManual ? `Automatic: ${BADGE_INFO[node.badge].label}` : "Automatic";
  return (
    <select
      aria-label="Move badge"
      value={node.badgeManual ? (node.badge ?? "none") : "auto"}
      onChange={(event) => choose(event.target.value)}
    >
      <option value="auto">{automatic}</option>
      <option value="none">No badge</option>
      {BADGES.map((badge) => (
        <option key={badge} value={badge}>
          {BADGE_INFO[badge].label}
        </option>
      ))}
    </select>
  );
}

function TagToggles({ node }: { node: CopenNode }) {
  const toggle = (tag: KeyIdeaTag) =>
    editNode(node.id, { tags: node.tags.includes(tag) ? node.tags.filter((t) => t !== tag) : [...node.tags, tag] });
  return (
    <div className="tags" role="group" aria-label="Key Ideas">
      {KEY_IDEA_TAGS.map((tag) => (
        <button key={tag} type="button" className="tag" aria-pressed={node.tags.includes(tag)} onClick={() => toggle(tag)}>
          {tag}
        </button>
      ))}
    </div>
  );
}

function NoteEditor({ node, docked }: { node: CopenNode; docked?: boolean }) {
  const view = useSettings((s) => s.noteView);
  const set = useSettings((s) => s.set);
  const text = (
    <textarea
      value={node.noteMd}
      aria-label="Note, in Markdown"
      placeholder="Why this move? What is the plan? Markdown works here."
      onChange={(event) => editNode(node.id, { noteMd: event.target.value }, `note:${node.id}`)}
      onKeyDown={(event) => {
        // Escape hands the arrow keys back to the board.
        if (event.key === "Escape" && docked) event.currentTarget.blur();
      }}
    />
  );
  const rendered = node.noteMd.trim() ? <Markdown source={node.noteMd} /> : <p className="note-empty">No note on this move.</p>;
  if (!docked) {
    return (
      <div className="note-split">
        {text}
        <div className="note-read">{rendered}</div>
      </div>
    );
  }
  return (
    <div className="note">
      <div className="note-head">
        <div className="segments" role="radiogroup" aria-label="Note view">
          {(["write", "read"] as const).map((name) => (
            <label key={name}>
              <input type="radio" name="note-view" checked={view === name} onChange={() => set({ noteView: name })} />
              <span>{name === "write" ? "Write" : "Read"}</span>
            </label>
          ))}
        </div>
        <button type="button" className="btn btn-quiet" onClick={() => openDialog((close) => <NoteDrawer onClose={() => close(null)} />)}>
          <Icon name="expand" size={16} /> Expand
        </button>
      </div>
      {view === "write" ? text : <div className="note-read">{rendered}</div>}
    </div>
  );
}

/** The same note with room to write. Edits the study directly, so both editors always agree. */
function NoteDrawer({ onClose }: { onClose: () => void }) {
  const tab = useActiveTab();
  const node = tab?.file.tree.nodes[tab.currentId];
  if (!node) return null;
  return (
    <Modal title={`Note on ${moveLabel(node) || "the starting position"}`} size="drawer" onClose={onClose}>
      <TagToggles node={node} />
      <NoteEditor node={node} />
      <footer>
        <button type="button" className="btn btn-primary" onClick={onClose}>
          Done
        </button>
      </footer>
    </Modal>
  );
}
