import { decodeHTML } from "entities";
import type { PhrasingContent, Root, RootContent } from "mdast";
import remarkParse from "remark-parse";
import { unified } from "unified";
import type { BlogTableOfContentsItem } from "./blog-types";

const htmlTagPattern = /<(?:[^<>"']|"[^"]*"|'[^']*')*>/g;
const nonTextElementPattern =
  /<(script|style|template|noscript)\b(?:[^<>"']|"[^"]*"|'[^']*')*>[\s\S]*?<\/\1\s*>/gi;

function getVisibleHtmlText(html: string): string {
  return decodeHTML(
    html
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(nonTextElementPattern, " ")
      .replace(htmlTagPattern, " "),
  );
}

export function estimateReadingTime(markdown: string): number {
  const body = markdown.split(/\r?\n/).filter((line) => !/^\s{0,3}#{1,6}\s/.test(line)).join(" ");
  const visibleText = getVisibleHtmlText(body
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[[^\]]*\]\([^)]*\)/g, " "))
    .replace(/[#>*_~`-]/g, " ");
  const words = visibleText.trim().split(/\s+/).filter(Boolean).length;

  return Math.max(1, Math.ceil(words / 220));
}

export function countBlogWords(markdown: string, html?: string | null): number {
  const content = html?.trim()
    ? getVisibleHtmlText(html)
    : markdown;

  return content.trim().split(/\s+/).filter(Boolean).length;
}

export function slugifyHeading(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "") || "section";
}

export function createUniqueHeadingId(value: string, used: Set<string>): string {
  const base = slugifyHeading(value);
  let id = base;
  let suffix = 2;

  while (used.has(id)) {
    id = `${base}-${suffix++}`;
  }

  used.add(id);
  return id;
}

export function extractTableOfContents(markdown: string): BlogTableOfContentsItem[] {
  const used = new Set<string>();
  const items: BlogTableOfContentsItem[] = [];
  const tree = unified().use(remarkParse).parse(markdown);

  const getHeadingText = (node: PhrasingContent): string => {
    if ("value" in node && typeof node.value === "string") return node.value;
    if ("alt" in node && typeof node.alt === "string") return node.alt;
    if (node.type === "break") return " ";
    if (node.type === "html") return "";
    if ("children" in node) return node.children.map(getHeadingText).join("");
    return "";
  };

  const visit = (node: Root | RootContent | PhrasingContent) => {
    if (node.type === "heading" && (node.depth === 2 || node.depth === 3)) {
      const text = node.children.map(getHeadingText).join("").trim() || "Section";
      items.push({
        id: createUniqueHeadingId(text, used),
        text,
        level: node.depth,
      });
      return;
    }

    if ("children" in node) node.children.forEach(visit);
  };

  visit(tree);

  return items;
}

/**
 * Adds semantic section headings to common plain-text article headings.
 * Existing Markdown structure is preserved for articles pasted from word processors.
 */
export function formatPlainTextArticleMarkdown(markdown: string): string {
  const headingPatterns = [
    /^quick facts\s*:/i,
    /^what you need before you start$/i,
    /^step\s+\d+\s*:/i,
    /^important notes$/i,
    /^good to know$/i,
    /^tips for the centre$/i,
    /^fees at a glance$/i,
    /^common problems and quick fixes$/i,
    /^who can register\?/i,
    /^avoid these scams and mistakes$/i,
    /^frequently asked questions$/i,
    /^final checklist$/i,
  ];
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const output: string[] = [];
  let inFence = false;
  let previousBlock: "start" | "paragraph" | "block" | "table" = "start";

  for (const sourceLine of lines) {
    const line = sourceLine.trim();
    if (!line) {
      if (output.length && output[output.length - 1] !== "") output.push("");
      previousBlock = "start";
      continue;
    }
    if (/^\s*(\x60{3}|~~~)/.test(sourceLine)) {
      inFence = !inFence;
      output.push(sourceLine);
      previousBlock = "block";
      continue;
    }
    if (inFence) {
      output.push(sourceLine);
      continue;
    }

    if (/^\s*\|/.test(sourceLine)) {
      if (previousBlock === "paragraph") output.push("");
      output.push(sourceLine);
      previousBlock = "table";
      continue;
    }

    const isMarkdownBlock = /^\s{0,3}(#{1,6}\s|>\s|[-*+]\s|\d+[.)]\s)/.test(sourceLine);
    if (isMarkdownBlock) {
      if (previousBlock === "paragraph") output.push("");
      output.push(sourceLine);
      previousBlock = "block";
      continue;
    }

    if (headingPatterns.some((pattern) => pattern.test(line))) {
      if (previousBlock !== "start") output.push("");
      output.push("## " + line);
      output.push("");
      previousBlock = "block";
      continue;
    }

    if (previousBlock === "paragraph" || previousBlock === "table") output.push("");
    output.push(sourceLine);
    previousBlock = "paragraph";
  }

  return output.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
