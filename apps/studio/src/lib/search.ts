import { markdownToText } from "@opening-studio/chess-ui";
import { moveLabel, subtree, type CopenFile, type KeyIdeaTag } from "@opening-studio/copen-format";

export interface SearchSource {
  key: string;
  file: CopenFile;
}

export interface SearchHit {
  key: string;
  nodeId: string;
  title: string;
  label: string;
  snippet: string;
  tags: KeyIdeaTag[];
}

const MAX_HITS = 200;

function excerpt(text: string, word: string | undefined): string {
  const flat = text.replace(/\s+/g, " ");
  const at = word ? flat.toLowerCase().indexOf(word) : 0;
  const start = Math.max(0, at - 30);
  return `${start ? "…" : ""}${flat.slice(start, start + 110)}${flat.length > start + 110 ? "…" : ""}`;
}

/** Finds nodes whose notes, tags or study title contain every word, limited to `tag` when given. */
export function search(sources: readonly SearchSource[], query: string, tag: KeyIdeaTag | null): SearchHit[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length && !tag) return [];
  const hits: SearchHit[] = [];
  for (const { key, file } of sources) {
    const { title, opening, line } = file.meta;
    const heading = [title, opening, line].join(" ").toLowerCase();
    for (const node of subtree(file.tree, file.tree.rootId)) {
      if (tag && !node.tags.includes(tag)) continue;
      const own = `${node.noteMd} ${node.tags.join(" ")}`.toLowerCase();
      const isRoot = node.id === file.tree.rootId;
      const inTitle = isRoot && words.length > 0 && words.every((w) => heading.includes(w));
      const inNode = words.length ? words.every((w) => own.includes(w)) : true;
      if (!inTitle && !inNode) continue;
      hits.push({
        key,
        nodeId: node.id,
        title: title || line || opening || "Untitled study",
        label: moveLabel(node) || "Start",
        snippet: excerpt(markdownToText(node.noteMd), words.find((w) => node.noteMd.toLowerCase().includes(w))),
        tags: node.tags,
      });
      if (hits.length >= MAX_HITS) return hits;
    }
  }
  return hits;
}
