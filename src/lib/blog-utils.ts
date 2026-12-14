import type { BlogTableOfContentsItem } from "./blog-types";

export function estimateReadingTime(markdown: string): number {
  const body = markdown.split(/\r?\n/).filter((line) => !/^\s{0,3}#{1,6}\s/.test(line)).join(" ");
  const words = body
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/[#>*_~`-]/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;

  return Math.max(1, Math.ceil(words / 220));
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

export function extractTableOfContents(markdown: string): BlogTableOfContentsItem[] {
  const used = new Map<string, number>();
  const items: BlogTableOfContentsItem[] = [];
  const add = (rawText: string, level: 2 | 3) => {
    const text = rawText.replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();
    const base = slugifyHeading(text);
    const count = used.get(base) ?? 0;
    used.set(base, count + 1);
    items.push({ id: count === 0 ? base : base + "-" + (count + 1), text, level });
  };
  if (/<h[23]\\b/i.test(markdown)) {
    const headings = markdown.matchAll(/<h([23])\\b[^>]*>([\\s\\S]*?)<\\/h\\1>/gi);
    for (const match of headings) add(match[2], Number(match[1]) as 2 | 3);
    return items;
  }
  let insideFence = false;
  for (const line of markdown.split(/\\r?\\n/)) {
    if (/^\\s*(\x60{3}|~~~)/.test(line)) { insideFence = !insideFence; continue; }
    if (insideFence) continue;
    const match = /^(##|###)\\s+(.+?)\\s*#*\\s*$/.exec(line.trim());
    if (match) add(match[2].replace(/\\*\\*|__|\\*|_|~~/g, ""), match[1].length as 2 | 3);
  }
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
