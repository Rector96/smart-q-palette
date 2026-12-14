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
