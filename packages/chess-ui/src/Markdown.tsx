import DOMPurify from "dompurify";
import { Marked } from "marked";
import { useMemo } from "react";

const marked = new Marked({ gfm: true, breaks: true });

// Notes come from other people's files: no images or embeds, so opening a study never calls out.
const PURIFY = {
  ALLOWED_TAGS: [
    "p", "br", "strong", "em", "del", "code", "pre", "blockquote", "ul", "ol", "li", "hr",
    "h1", "h2", "h3", "h4", "h5", "h6", "a", "table", "thead", "tbody", "tr", "th", "td",
  ],
  ALLOWED_ATTR: ["href", "title", "target", "rel"],
  ALLOWED_URI_REGEXP: /^(https?:|mailto:)/i,
};

let purifier: ReturnType<typeof DOMPurify> | null = null;

function createPurifier() {
  const instance = DOMPurify(window);
  instance.addHook("afterSanitizeAttributes", (element) => {
    if (element.tagName === "A") {
      element.setAttribute("target", "_blank");
      element.setAttribute("rel", "noopener noreferrer");
    }
  });
  return instance;
}

function toHtml(source: string): string {
  purifier ??= createPurifier();
  return purifier.sanitize(marked.parse(source, { async: false }), PURIFY);
}

export function Markdown({ source }: { source: string }) {
  const html = useMemo(() => toHtml(source), [source]);
  return <div className="markdown" dangerouslySetInnerHTML={{ __html: html }} />;
}

/** Plain text of a note, one paragraph per line. */
export function markdownToText(source: string): string {
  const body = new DOMParser().parseFromString(toHtml(source), "text/html").body;
  body.querySelectorAll("br").forEach((br) => br.replaceWith("\n"));
  const blocks = body.querySelectorAll("p, li, h1, h2, h3, h4, h5, h6, pre, tr");
  const texts = [...blocks].filter((b) => !b.querySelector("p, li")).map((b) => b.textContent?.trim() ?? "");
  return texts.filter(Boolean).join("\n");
}
