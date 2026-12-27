import {
  START_FEN,
  createCopen,
  moveNumberOf,
  type Arrow,
  type Badge,
  type CopenFile,
  type CopenNode,
  type Highlight,
  KEY_IDEA_TAGS,
  type KeyIdeaTag,
} from "@opening-studio/copen-format";
import { fenProblem, positionKey, tryMove } from "@opening-studio/copen-format/chess";
import { addMove } from "./tree-edit";

const NAG_BADGE: Record<number, Badge> = { 1: "great", 2: "mistake", 3: "brilliant", 4: "blunder", 6: "inaccuracy" };
const BADGE_NAG: Partial<Record<Badge, number>> = { great: 1, mistake: 2, brilliant: 3, blunder: 4, inaccuracy: 6 };
const SUFFIX_NAG: Record<string, number> = { "!": 1, "?": 2, "!!": 3, "??": 4, "!?": 5, "?!": 6 };
const PGN_COLOR: Record<string, string> = { G: "#4f9a2f", R: "#e0402f", B: "#3c8fd0", Y: "#f0a31c" };

/** Nearest of the four colours PGN tools understand. */
function colorLetter(color: string): string {
  const exact = Object.entries(PGN_COLOR).find(([, value]) => value.toLowerCase() === color.toLowerCase());
  if (exact) return exact[0];
  const named: Record<string, string> = { green: "G", red: "R", blue: "B", yellow: "Y", orange: "Y" };
  return named[color.toLowerCase()] ?? "Y";
}

// ---------------------------------------------------------------- export

function commentOf(node: CopenNode): string {
  const parts: string[] = [];
  if (node.highlights.length) {
    parts.push(`[%csl ${node.highlights.map((h) => colorLetter(h.color) + h.square).join(",")}]`);
  }
  if (node.arrows.length) {
    parts.push(`[%cal ${node.arrows.map((a) => colorLetter(a.color) + a.from + a.to).join(",")}]`);
  }
  if (node.mate !== null && node.mate !== 0) parts.push(`[%eval #${node.mate}]`);
  else if (node.eval !== null) parts.push(`[%eval ${(node.eval / 100).toFixed(2)}]`);
  if (node.tags.length) parts.push(`[%tags ${node.tags.join("|")}]`);
  // A closing brace would end the comment early, and PGN has no way to escape one.
  if (node.noteMd.trim()) parts.push(node.noteMd.trim().replaceAll("{", "(").replaceAll("}", ")"));
  return parts.length ? `{ ${parts.join(" ")} }` : "";
}

export function exportPgn(file: CopenFile): string {
  const { meta, tree } = file;
  const root = tree.nodes[tree.rootId]!;
  const header = (name: string, value: string) =>
    `[${name} "${value.replaceAll("\\", "\\\\").replaceAll('"', '\\"').replace(/\s+/g, " ")}"]`;
  const headers = [
    header("Event", meta.title || "Opening study"),
    header("Site", "?"),
    header("Date", meta.updatedAt.slice(0, 10).replaceAll("-", ".")),
    header("Round", "?"),
    header("White", "?"),
    header("Black", "?"),
    header("Result", "*"),
    header("Annotator", meta.author),
    header("Opening", meta.opening),
    header("Variation", meta.line),
    header("Orientation", meta.side === "w" ? "white" : "black"),
  ];
  if (root.fen !== START_FEN) headers.push(header("SetUp", "1"), header("FEN", root.fen));

  const out: string[] = [];
  const emitMove = (node: CopenNode, showNumber: boolean) => {
    const { number, white } = moveNumberOf(node);
    if (white) out.push(`${number}.`);
    else if (showNumber) out.push(`${number}...`);
    out.push(node.san);
    const nag = node.badge && BADGE_NAG[node.badge];
    if (nag) out.push(`$${nag}`);
    const comment = commentOf(node);
    if (comment) out.push(comment);
    return comment !== "";
  };
  const emitLine = (startId: string, siblings: string[]) => {
    let id: string | undefined = startId;
    let rest = siblings;
    let showNumber = true;
    while (id) {
      const node: CopenNode = tree.nodes[id]!;
      showNumber = emitMove(node, showNumber);
      for (const sibling of rest) {
        out.push("(");
        emitLine(sibling, []);
        out.push(")");
        showNumber = true;
      }
      [id, ...rest] = node.childrenIds;
    }
  };

  const intro = commentOf(root);
  if (intro) out.push(intro);
  const [first, ...rest] = root.childrenIds;
  if (first) emitLine(first, rest);
  out.push("*");
  return `${headers.join("\n")}\n\n${out.join(" ").replaceAll("( ", "(").replaceAll(" )", ")")}\n`;
}

// ---------------------------------------------------------------- import

type Token =
  | { kind: "header"; name: string; value: string }
  | { kind: "comment" | "san"; text: string }
  | { kind: "nag"; value: number }
  | { kind: "open" | "close" | "result" };

const TOKEN =
  /\[\s*(\w+)\s+"((?:[^"\\]|\\.)*)"\s*\]|\{([^}]*)\}|;([^\n]*)|^%[^\n]*|\$(\d+)|(\()|(\))|(1-0|0-1|1\/2-1\/2|\*)|\d+\.*(?![-\w])|\.+|([a-hKQRBNO0][\w=+#-]*)([!?]{1,2})?|([!?]{1,2})/gm;

function* tokenize(text: string): Generator<Token> {
  let end = 0;
  for (const m of text.matchAll(TOKEN)) {
    const skipped = text.slice(end, m.index).trim();
    if (skipped) throw new Error(`Could not read "${skipped.slice(0, 20)}" in this PGN.`);
    end = m.index + m[0].length;
    if (m[1] !== undefined) yield { kind: "header", name: m[1], value: m[2]!.replace(/\\(.)/g, "$1") };
    else if (m[3] !== undefined || m[4] !== undefined) yield { kind: "comment", text: (m[3] ?? m[4])!.trim() };
    else if (m[5]) yield { kind: "nag", value: Number(m[5]) };
    else if (m[6]) yield { kind: "open" };
    else if (m[7]) yield { kind: "close" };
    else if (m[8]) yield { kind: "result" };
    else if (m[9]) {
      yield { kind: "san", text: m[9] };
      if (m[10]) yield { kind: "nag", value: SUFFIX_NAG[m[10]]! };
    } else if (m[11]) yield { kind: "nag", value: SUFFIX_NAG[m[11]]! };
  }
  const rest = text.slice(end).trim();
  if (rest) throw new Error(`Could not read "${rest.slice(0, 20)}" in this PGN.`);
}

function applyComment(node: CopenNode, text: string): CopenNode {
  const next = { ...node };
  const prose = text
    .replace(/\[%(\w+)\s+([^\]]*)\]/g, (_, command: string, value: string) => {
      const items = value.split(",").map((v) => v.trim());
      if (command === "csl") {
        const found: Highlight[] = items
          .filter((v) => /^[GRBY][a-h][1-8]$/.test(v))
          .map((v) => ({ square: v.slice(1), color: PGN_COLOR[v[0]!]! }));
        next.highlights = [...next.highlights, ...found];
      } else if (command === "cal") {
        const found: Arrow[] = items
          .filter((v) => /^[GRBY]([a-h][1-8]){2}$/.test(v) && v.slice(1, 3) !== v.slice(3, 5))
          .map((v) => ({ from: v.slice(1, 3), to: v.slice(3, 5), color: PGN_COLOR[v[0]!]! }));
        next.arrows = [...next.arrows, ...found];
      } else if (command === "eval") {
        const score = value.split(",")[0]!.trim();
        if (/^#-?\d+$/.test(score)) next.mate = Number(score.slice(1));
        else if (score && Number.isFinite(Number(score))) next.eval = Math.round(Number(score) * 100);
      } else if (command === "tags") {
        const known = value.split("|").filter((t): t is KeyIdeaTag => (KEY_IDEA_TAGS as readonly string[]).includes(t));
        next.tags = [...new Set([...next.tags, ...known])];
      }
      return "";
    })
    .trim();
  // The same comment often repeats when several games share an opening.
  if (prose && !next.noteMd.includes(prose)) next.noteMd = next.noteMd ? `${next.noteMd}\n\n${prose}` : prose;
  return next;
}

interface Game {
  headers: Record<string, string>;
  tokens: Token[];
}

function splitGames(text: string): Game[] {
  const games: Game[] = [];
  let game: Game = { headers: {}, tokens: [] };
  const flush = () => {
    if (game.tokens.length || Object.keys(game.headers).length) games.push(game);
    game = { headers: {}, tokens: [] };
  };
  for (const token of tokenize(text)) {
    if (token.kind === "header") {
      if (game.tokens.length) flush();
      game.headers[token.name] = token.value;
    } else if (token.kind === "result") flush();
    else game.tokens.push(token);
  }
  flush();
  return games;
}

/** Plays a game's moves into `file`, merging with whatever lines are already there. */
function playInto(file: CopenFile, tokens: Token[]): CopenFile {
  let current = file.tree.rootId;
  const stack: string[] = [];
  const update = (id: string, change: (node: CopenNode) => CopenNode) => {
    file.tree.nodes[id] = change(file.tree.nodes[id]!);
  };
  for (const token of tokens) {
    switch (token.kind) {
      case "san": {
        const node = file.tree.nodes[current]!;
        const move = tryMove(node.fen, token.text.replaceAll("0-0", "O-O").replaceAll("O-0", "O-O"));
        if (!move) {
          const { number, white } = moveNumberOf(node);
          const at = white ? `${number}...` : `${number + 1}.`;
          throw new Error(`${at} ${token.text} is not a legal move, so the PGN was not imported.`);
        }
        ({ file, id: current } = addMove(file, current, move));
        break;
      }
      case "open": {
        const parent = file.tree.nodes[current]!.parentId;
        if (!parent) throw new Error("A variation starts before the first move, so the PGN was not imported.");
        stack.push(current);
        current = parent;
        break;
      }
      case "close": {
        const back = stack.pop();
        if (!back) throw new Error("The PGN has an unmatched closing bracket.");
        current = back;
        break;
      }
      case "comment":
        update(current, (node) => applyComment(node, token.text));
        break;
      case "nag": {
        const badge = NAG_BADGE[token.value];
        if (badge && current !== file.tree.rootId) update(current, (node) => ({ ...node, badge, badgeManual: true }));
        break;
      }
    }
  }
  if (stack.length) throw new Error("The PGN has an unclosed variation.");
  return file;
}

/**
 * Reads a PGN of one or more games. Games from the same starting position become one study with
 * variations; a different starting position begins another study.
 */
export function importPgn(text: string): CopenFile[] {
  const studies = new Map<string, CopenFile>();
  for (const { headers, tokens } of splitGames(text.replace(/^\uFEFF/, ""))) {
    const fen = headers.FEN ?? START_FEN;
    const problem = headers.FEN ? fenProblem(headers.FEN) : null;
    if (problem) throw new Error(`The PGN's starting position is not valid: ${problem}.`);
    const key = positionKey(fen);
    const clean = (value: string | undefined) => (value && value !== "?" ? value : "");
    const study =
      studies.get(key) ??
      createCopen(
        {
          title: clean(headers.Event) || clean(headers.Opening) || "Imported PGN",
          opening: clean(headers.Opening),
          line: clean(headers.Variation),
          author: clean(headers.Annotator),
          side: headers.Orientation?.toLowerCase() === "black" ? "b" : "w",
        },
        fen,
      );
    studies.set(key, playInto(study, tokens));
  }
  if (!studies.size) throw new Error("There are no games in this PGN.");
  return [...studies.values()];
}
