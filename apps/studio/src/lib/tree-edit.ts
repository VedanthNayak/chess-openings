/** Pure edits to a study. Each returns a new file and leaves the old one untouched, which is what undo relies on. */
import { createNode, pathTo, subtree, type CopenFile, type CopenNode } from "@opening-studio/copen-format";
import type { PlayedMove } from "@opening-studio/copen-format/chess";

export function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(9));
  return "n" + [...bytes].map((b) => (b % 36).toString(36)).join("");
}

const withNodes = (file: CopenFile, nodes: Record<string, CopenNode>): CopenFile => ({
  ...file,
  tree: { ...file.tree, nodes: { ...file.tree.nodes, ...nodes } },
});

export function patchNode(file: CopenFile, id: string, patch: Partial<CopenNode>): CopenFile {
  const node = file.tree.nodes[id];
  return node ? withNodes(file, { [id]: { ...node, ...patch } }) : file;
}

/** Follows an existing move or adds it as the last variation. */
export function addMove(
  file: CopenFile,
  parentId: string,
  move: Pick<PlayedMove, "san" | "fen">,
): { file: CopenFile; id: string } {
  const parent = file.tree.nodes[parentId]!;
  const existing = parent.childrenIds.find((id) => file.tree.nodes[id]!.san === move.san);
  if (existing) return { file, id: existing };
  const node = createNode({ id: newId(), san: move.san, fen: move.fen, parentId });
  return {
    file: withNodes(file, {
      [node.id]: node,
      [parentId]: { ...parent, childrenIds: [...parent.childrenIds, node.id] },
    }),
    id: node.id,
  };
}

export function deleteSubtree(file: CopenFile, id: string): CopenFile {
  const node = file.tree.nodes[id];
  if (!node?.parentId) return file;
  const nodes = { ...file.tree.nodes };
  for (const gone of subtree(file.tree, id)) delete nodes[gone.id];
  const parent = nodes[node.parentId]!;
  nodes[parent.id] = { ...parent, childrenIds: parent.childrenIds.filter((c) => c !== id) };
  return { ...file, tree: { ...file.tree, nodes } };
}

/** Makes the line through `id` the first choice at every branch above it. */
export function promoteToMainline(file: CopenFile, id: string): CopenFile {
  const changed: Record<string, CopenNode> = {};
  const path = pathTo(file.tree, id);
  for (let i = 1; i < path.length; i++) {
    const parent = path[i - 1]!;
    const child = path[i]!.id;
    if (parent.childrenIds[0] !== child) {
      changed[parent.id] = { ...parent, childrenIds: [child, ...parent.childrenIds.filter((c) => c !== child)] };
    }
  }
  return Object.keys(changed).length ? withNodes(file, changed) : file;
}

export function reorderSibling(file: CopenFile, id: string, by: -1 | 1): CopenFile {
  const parentId = file.tree.nodes[id]?.parentId;
  if (!parentId) return file;
  const parent = file.tree.nodes[parentId]!;
  const from = parent.childrenIds.indexOf(id);
  const to = from + by;
  if (to < 0 || to >= parent.childrenIds.length) return file;
  const childrenIds = [...parent.childrenIds];
  [childrenIds[from], childrenIds[to]] = [childrenIds[to]!, childrenIds[from]!];
  return withNodes(file, { [parentId]: { ...parent, childrenIds } });
}

export const isMainline = (file: CopenFile, id: string): boolean => promoteToMainline(file, id) === file;
