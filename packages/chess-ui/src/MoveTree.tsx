import { moveNumberOf, type CopenNode, type CopenTree } from "@opening-studio/copen-format";
import { memo, useEffect, useRef, type ReactNode } from "react";
import { BADGE_IMAGES, BADGE_INFO } from "./badges";
import { Icon } from "./parts";

interface TreeProps {
  tree: CopenTree;
  currentId: string;
  onSelect: (id: string) => void;
}

/** Mainline in two columns with sidelines nested underneath, the way chess players read analysis. */
export function MoveTree({ tree, currentId, onSelect }: TreeProps) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Scrolls only the list itself. scrollIntoView would also move the page around it.
    const scroller = box.current?.parentElement;
    const active = box.current?.querySelector("[aria-current]");
    if (!scroller || !active || scroller.scrollHeight <= scroller.clientHeight) return;
    const view = scroller.getBoundingClientRect();
    const item = active.getBoundingClientRect();
    if (item.top < view.top) scroller.scrollTop += item.top - view.top - 8;
    else if (item.bottom > view.bottom) scroller.scrollTop += item.bottom - view.bottom + 8;
  }, [currentId]);

  const token = (node: CopenNode) => (
    <MoveToken key={node.id} node={node} active={node.id === currentId} onSelect={onSelect} />
  );

  const rows: ReactNode[] = [];
  let white: ReactNode = null;
  let parent = tree.nodes[tree.rootId]!;
  while (parent.childrenIds.length) {
    const [mainId, ...sidelines] = parent.childrenIds;
    const node = tree.nodes[mainId!]!;
    const { number, white: whiteMoved } = moveNumberOf(node);
    if (whiteMoved) white = token(node);
    const lastMove = node.childrenIds.length === 0;
    if (!whiteMoved || sidelines.length || lastMove) {
      rows.push(
        <div className="move-row" key={node.id}>
          <span className="move-number">{number}.</span>
          {white ?? <span className="move-gap">…</span>}
          {whiteMoved ? null : token(node)}
        </div>,
      );
      white = null;
    }
    if (sidelines.length) {
      rows.push(
        <div className="variations" key={`${node.id}-v`}>
          {sidelines.map((id) => (
            <Variation key={id} tree={tree} firstId={id} token={token} />
          ))}
        </div>,
      );
    }
    parent = node;
  }

  return (
    <div className="move-tree" ref={box}>
      {rows.length ? rows : <p className="move-tree-empty">No moves yet.</p>}
    </div>
  );
}

function Variation(props: { tree: CopenTree; firstId: string; token: (node: CopenNode) => ReactNode }) {
  const { tree, firstId, token } = props;
  const parts: ReactNode[] = [];
  let showNumber = true;
  let id: string | undefined = firstId;
  while (id) {
    const node: CopenNode = tree.nodes[id]!;
    const { number, white } = moveNumberOf(node);
    parts.push(
      <span className="move-inline" key={id}>
        {(white || showNumber) && <span className="move-number">{`${number}${white ? "." : "..."}`}</span>}
        {token(node)}
      </span>,
    );
    showNumber = false;
    // Sidelines of this move, drawn once, after the move they are an alternative to.
    const siblings: string[] = id === firstId ? [] : tree.nodes[node.parentId!]!.childrenIds.slice(1);
    if (siblings.length) {
      parts.push(
        <div className="variations" key={`${id}-v`}>
          {siblings.map((sibling) => (
            <Variation key={sibling} tree={tree} firstId={sibling} token={token} />
          ))}
        </div>,
      );
      showNumber = true;
    }
    id = node.childrenIds[0];
  }
  return <div className="variation">{parts}</div>;
}

const MoveToken = memo(function MoveToken(props: {
  node: CopenNode;
  active: boolean;
  onSelect: (id: string) => void;
}) {
  const { node, active } = props;
  const hasNote = node.noteMd.trim() !== "";
  return (
    <button
      type="button"
      className="move"
      aria-current={active || undefined}
      title={node.tags.length ? node.tags.join(", ") : undefined}
      onClick={() => props.onSelect(node.id)}
    >
      {node.badge && node.badge !== "book" && <img src={BADGE_IMAGES[node.badge]} alt={BADGE_INFO[node.badge].label} />}
      {node.san}
      {node.sound && (
        <span className="move-sound" role="img" aria-label="Has a sound effect">
          <Icon name="sound" size={13} />
        </span>
      )}
      {(hasNote || node.tags.length > 0) && <i className="move-dot" role="img" aria-label="Has a note or tags" />}
    </button>
  );
});
