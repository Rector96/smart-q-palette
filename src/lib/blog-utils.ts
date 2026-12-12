import type { BlogTableOfContentsItem } from "./blog-types";

export function estimateReadingTime(markdown: string): number {
  const body = markdown.split(/\r?\n/).filter((line) => !/^\\s{0,3}#{1,6}\\s/.test(line)).join(" ");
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

  let insideFence = false;
  for (const line of markdown.split(/\r?\n/)) {
    if (/^\s*```/.test(line) || /^\s*~~~/.test(line)) {
      insideFence = !insideFence;
      continue;
    }
    if (insideFence) continue;

    const match = /^(##|###)\s+(.+?)\s*#*\s*$/.exec(line.trim());
    if (!match) continue;

    const text = match[2].replace(/\*\*|__|\*|_|~~/g, "").trim();
    const base = slugifyHeading(text);
    const count = used.get(base) ?? 0;
    used.set(base, count + 1);

    items.push({
      id: count === 0 ? base : `${base}-${count + 1}`,
      text,
      level: match[1].length as 2 | 3,
    });
  }

  return items;
}
