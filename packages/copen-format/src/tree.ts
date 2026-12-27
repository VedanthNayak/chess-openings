import { DEFAULT_STAGE, type CopenFile, type CopenMeta, type CopenNode, type CopenTree } from "./schema";

export const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

export function createNode(init: Pick<CopenNode, "id" | "san" | "fen" | "parentId">): CopenNode {
  return {
    ...init,
    childrenIds: [],
    eval: null,
    mate: null,
    badge: null,
    badgeManual: false,
    noteMd: "",
    tags: [],
    arrows: [],
    highlights: [],
    sound: null,
  };
}

export function createCopen(meta: Partial<CopenMeta> = {}, fen: string = START_FEN): CopenFile {
  return {
    meta: {
      title: "",
      opening: "",
      line: "",
      side: "w",
      author: "",
      stage: DEFAULT_STAGE,
      updatedAt: new Date().toISOString(),
      changelog: [],
      previewPlies: 8,
      ...meta,
    },
    tree: { rootId: "root", nodes: { root: createNode({ id: "root", san: "", fen, parentId: null }) } },
    sounds: {},
  };
}

/** Nodes from the root to `id`, both included. */
export function pathTo(tree: CopenTree, id: string): CopenNode[] {
  const path: CopenNode[] = [];
  for (let node = tree.nodes[id]; node; node = node.parentId ? tree.nodes[node.parentId] : undefined) {
    path.push(node);
  }
  return path.reverse();
}

/** `id` followed by first children to the end of the line. */
export function lineFrom(tree: CopenTree, id: string): CopenNode[] {
  const line: CopenNode[] = [];
  for (let node = tree.nodes[id]; node; node = node.childrenIds[0] ? tree.nodes[node.childrenIds[0]] : undefined) {
    line.push(node);
  }
  return line;
}

/** `id` and everything below it, parents before children, mainline first. */
export function subtree(tree: CopenTree, id: string): CopenNode[] {
  const out: CopenNode[] = [];
  const stack = [id];
  while (stack.length) {
    const node = tree.nodes[stack.pop()!]!;
    out.push(node);
    for (let i = node.childrenIds.length - 1; i >= 0; i--) stack.push(node.childrenIds[i]!);
  }
  return out;
}

/** Keeps every variation, cut off after `plies` half-moves from the root. */
export function truncateToPlies(file: CopenFile, plies: number): CopenFile {
  const { rootId, nodes } = file.tree;
  const kept: Record<string, CopenNode> = {};
  let level = [rootId];
  for (let depth = 0; level.length; depth++) {
    const next: string[] = [];
    for (const id of level) {
      const node = nodes[id]!;
      const last = depth >= plies;
      kept[id] = last ? { ...node, childrenIds: [] } : node;
      if (!last) next.push(...node.childrenIds);
    }
    level = next;
  }
  return pruneSounds({ ...file, tree: { rootId, nodes: kept } });
}

/** Leaves out clips that no move uses. Returns the same object when there is nothing to drop. */
export function pruneSounds(file: CopenFile): CopenFile {
  const used = new Set(Object.values(file.tree.nodes).map((node) => node.sound));
  const kept = Object.entries(file.sounds).filter(([id]) => used.has(id));
  return kept.length === Object.keys(file.sounds).length ? file : { ...file, sounds: Object.fromEntries(kept) };
}

/** Move number and side for the move that led to a node, read from the FEN after it. */
export function moveNumberOf(node: CopenNode): { number: number; white: boolean } {
  const [, turn, , , , full] = node.fen.split(" ");
  const fullmove = Number(full) || 1;
  return turn === "b" ? { number: fullmove, white: true } : { number: fullmove - 1, white: false };
}

/** "7. Nf3" or "7... Nc6". Empty for the root. */
export function moveLabel(node: CopenNode): string {
  if (!node.san) return "";
  const { number, white } = moveNumberOf(node);
  return `${number}${white ? "." : "..."} ${node.san}`;
}
