import { z } from "zod";

export const BADGES = [
  "book",
  "brilliant",
  "great",
  "best",
  "good",
  "inaccuracy",
  "mistake",
  "blunder",
] as const;

export const KEY_IDEA_TAGS = [
  "Central Break",
  "Trap",
  "Prophylaxis",
  "Endgame Plan",
  "Weak Square",
  "Initiative",
] as const;

export const DEFAULT_STAGE = "low-int->NM";

const square = z.string().regex(/^[a-h][1-8]$/, "must be a square such as e4");
// Colours reach SVG attributes and canvas styles, so only plain colour syntax is allowed.
const color = z.string().regex(/^(#[0-9a-fA-F]{3,8}|[a-zA-Z]{3,24})$/, "must be a hex or named colour");
const isoDateTime = z.iso.datetime({ offset: true });

/** A built-in effect such as `ding`, or `own-` and a hash for a clip stored in the file. */
const soundId = z.string().regex(/^[a-z0-9-]{1,40}$/, "must be a sound id");

/** A sound the author added. The clip travels inside the file, so the reader needs nothing else. */
export const MAX_SOUND_BYTES = 1024 * 1024;
export const SOUND_TYPES = ["audio/mpeg", "audio/wav", "audio/ogg", "audio/mp4", "audio/webm"] as const;
export const soundSchema = z.object({
  name: z.string().min(1).max(60),
  type: z.enum(SOUND_TYPES),
  /** Base64. */
  data: z
    .string()
    .max(Math.ceil(MAX_SOUND_BYTES / 3) * 4)
    .regex(/^[A-Za-z0-9+/]+={0,2}$/, "must be base64"),
});

/** Node ids are record keys, so names that collide with Object.prototype are refused. */
const nodeId = z
  .string()
  .regex(/^[A-Za-z0-9_-]{1,64}$/, "must be 1-64 letters, digits, _ or -")
  .refine((id) => !(id in Object.prototype), "is a reserved name");

export const arrowSchema = z.object({ from: square, to: square, color });
export const highlightSchema = z.object({ square, color });

export const changelogEntrySchema = z.object({
  date: z.union([z.iso.date(), isoDateTime]),
  summary: z.string(),
});

export const metaSchema = z.object({
  title: z.string(),
  opening: z.string(),
  line: z.string(),
  side: z.enum(["w", "b"]),
  author: z.string(),
  stage: z.string(),
  updatedAt: isoDateTime,
  changelog: z.array(changelogEntrySchema),
  previewPlies: z.number().int().min(0),
});

// Unknown keys are dropped by z.object, so engine lines can never survive a save.
export const nodeSchema = z.object({
  id: nodeId,
  san: z.string().max(16),
  fen: z.string().max(100),
  parentId: nodeId.nullable(),
  childrenIds: z.array(nodeId),
  eval: z.number().nullable(),
  mate: z.number().int().nullable(),
  badge: z.enum(BADGES).nullable(),
  badgeManual: z.boolean(),
  noteMd: z.string(),
  tags: z.array(z.enum(KEY_IDEA_TAGS)),
  arrows: z.array(arrowSchema),
  highlights: z.array(highlightSchema),
  /** Plays when the move is reached. Files from before this existed have none. */
  sound: soundId.nullable().default(null),
});

export const treeSchema = z
  .object({ rootId: nodeId, nodes: z.record(nodeId, nodeSchema) })
  .superRefine((tree, ctx) => {
    const problem = findStructuralProblem(tree);
    if (problem) ctx.addIssue({ code: "custom", message: problem, path: ["nodes"] });
  });

export const copenSchema = z.object({
  meta: metaSchema,
  tree: treeSchema,
  /** The author's own clips, by id. */
  sounds: z.record(soundId, soundSchema).default({}),
});

export type Badge = (typeof BADGES)[number];
export type KeyIdeaTag = (typeof KEY_IDEA_TAGS)[number];
export type Side = "w" | "b";
export type Arrow = z.infer<typeof arrowSchema>;
export type Highlight = z.infer<typeof highlightSchema>;
export type ChangelogEntry = z.infer<typeof changelogEntrySchema>;
export type OwnSound = z.infer<typeof soundSchema>;
export type CopenMeta = z.infer<typeof metaSchema>;
export type CopenNode = z.infer<typeof nodeSchema>;
export type CopenTree = z.infer<typeof treeSchema>;
export type CopenFile = z.infer<typeof copenSchema>;

/** Checks that parent and child links describe exactly one tree. Iterative, so depth is not a limit. */
function findStructuralProblem(tree: { rootId: string; nodes: Record<string, CopenNode> }): string | null {
  const { nodes, rootId } = tree;
  const root = nodes[rootId];
  if (!root) return `root node "${rootId}" is missing`;
  if (root.parentId !== null) return "root node must not have a parent";
  if (root.san !== "") return "root node must have an empty san";

  const seen = new Set<string>([rootId]);
  const stack = [rootId];
  while (stack.length) {
    const id = stack.pop()!;
    const node = nodes[id]!;
    if (node.id !== id) return `node "${id}" has the mismatched id "${node.id}"`;
    for (const childId of node.childrenIds) {
      const child = nodes[childId];
      if (!child) return `node "${id}" lists a missing child "${childId}"`;
      if (seen.has(childId)) return `node "${childId}" is linked more than once`;
      if (child.parentId !== id) return `node "${childId}" does not point back to its parent "${id}"`;
      if (child.san === "") return `node "${childId}" has no move`;
      seen.add(childId);
      stack.push(childId);
    }
  }
  const total = Object.keys(nodes).length;
  return seen.size === total ? null : `${total - seen.size} node(s) are not reachable from the root`;
}
