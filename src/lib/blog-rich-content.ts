import DOMPurify from "dompurify";
import { decodeHTML } from "entities";
import type { BlogTableOfContentsItem } from "@/lib/blog-types";
import {
  createUniqueHeadingId,
  extractTableOfContents,
} from "@/lib/blog-utils";
import {
  BLOG_RICH_ALLOWED_STYLES,
  BLOG_RICH_ALLOWED_TAGS,
  getBlogRichAllowedAttributes,
  getBlogWordHeadingLevel,
  isBlogRichAttributeAllowed,
} from "./blog-rich-content-policy";
import { sanitizeBlogRichContentForServer } from "./blog-rich-content-server";

const allowedStyleProperties = new Map(Object.entries(BLOG_RICH_ALLOWED_STYLES));

function getHeadingText(html: string): string {
  return decodeHTML(html.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

if (typeof window !== "undefined") {
  DOMPurify.addHook("uponSanitizeAttribute", (element, data) => {
    if (!isBlogRichAttributeAllowed(element.nodeName, data.attrName.toLowerCase())) {
      data.keepAttr = false;
      return;
    }

    if (data.attrName === "style") {
      const styles = data.attrValue.split(";").flatMap((declaration) => {
        const separator = declaration.indexOf(":");
        if (separator < 0) return [];
        const property = declaration.slice(0, separator).trim().toLowerCase();
        const value = declaration.slice(separator + 1).trim();
        const validator = allowedStyleProperties.get(property);
        return validator?.test(value) ? [`${property}: ${value}`] : [];
      });
      data.attrValue = styles.join("; ");
      data.keepAttr = Boolean(data.attrValue);
    }

    if (data.attrName === "href" || data.attrName === "src") {
      const value = data.attrValue.trim();
      const scheme = /^([a-z][a-z\d+.-]*:)/i.exec(value)?.[1]?.toLowerCase();
      let safeScheme = !scheme || ["http:", "https:", "mailto:", "tel:"].includes(scheme);
      if (element.nodeName === "IMG" && data.attrName === "src") {
        safeScheme = /^https?:\/\//i.test(value);
        if (safeScheme) {
          try {
            const parsed = new URL(value);
            safeScheme = Boolean(parsed.hostname) && !parsed.username && !parsed.password;
          } catch {
            safeScheme = false;
          }
        }
      }
      if (!safeScheme || value.startsWith("//")) data.keepAttr = false;
    }
  });
}
export function sanitizeBlogRichContent(html: string): string {
  if (typeof document === "undefined") return sanitizeBlogRichContentForServer(html);

  const parsed = new DOMParser().parseFromString(html, "text/html");

  parsed.body.querySelectorAll("p").forEach((paragraph) => {
    const level = getBlogWordHeadingLevel(
      paragraph.getAttribute("class"),
      paragraph.getAttribute("style"),
    );
    if (!level) return;

    const heading = parsed.createElement(`h${level === 1 ? 2 : level}`);
    Array.from(paragraph.attributes).forEach((attribute) => {
      if (attribute.name !== "class") heading.setAttribute(attribute.name, attribute.value);
    });
    heading.replaceChildren(...Array.from(paragraph.childNodes));
    paragraph.replaceWith(heading);
  });

  // Article title is already the page's H1; body H1s must become H2s.
  parsed.body.querySelectorAll("h1").forEach((heading) => {
    const replacement = parsed.createElement("h2");
    Array.from(heading.attributes).forEach((attribute) => {
      replacement.setAttribute(attribute.name, attribute.value);
    });
    replacement.replaceChildren(...Array.from(heading.childNodes));
    heading.replaceWith(replacement);
  });

  const safeHtml = DOMPurify.sanitize(parsed.body.innerHTML, {
    ALLOWED_TAGS: BLOG_RICH_ALLOWED_TAGS,
    ALLOWED_ATTR: getBlogRichAllowedAttributes(),
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
    ALLOW_UNKNOWN_PROTOCOLS: false,
  });
  const sanitized = new DOMParser().parseFromString(safeHtml, "text/html");
  sanitized.body.querySelectorAll('a[target="_blank"]').forEach((link) => {
    link.setAttribute("rel", "noopener noreferrer");
  });
  return sanitized.body.innerHTML;
}
export function hasBlogPostContent(markdown: string, html: string | null | undefined): boolean {
  if (markdown.trim()) return true;
  const safeHtml = sanitizeBlogRichContent(html ?? "");
  if (typeof document === "undefined") {
    const text = decodeHTML(safeHtml.replace(/<[^>]*>/g, " ")).trim();
    return Boolean(text || /<img\b[^>]*\bsrc=/i.test(safeHtml));
  }

  const content = new DOMParser().parseFromString(safeHtml, "text/html");
  return Boolean(content.body.textContent?.trim() || content.body.querySelector("img[src]"));
}

function getNonHeadingIds(html: string): Set<string> {
  const withoutTocHeadings = html.replace(/<h[23]\b[^>]*>[\s\S]*?<\/h[23]\s*>/gi, "");
  const ids = new Set<string>();
  const idPattern = /\bid\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;

  for (const match of withoutTocHeadings.matchAll(idPattern)) {
    const id = match[1] ?? match[2] ?? match[3];
    if (id) ids.add(decodeHTML(id));
  }

  return ids;
}

export function extractTableOfContentsFromHtml(html: string): BlogTableOfContentsItem[] {
  const used = getNonHeadingIds(html);
  const items: BlogTableOfContentsItem[] = [];
  const headingPattern = /<h([23])\b[^>]*>([\s\S]*?)<\/h\1\s*>/gi;

  for (const match of html.matchAll(headingPattern)) {
    const text = getHeadingText(match[2]) || "Section";
    const existingIdMatch = /\bid\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(match[0]);
    const existingId = existingIdMatch
      ? decodeHTML(existingIdMatch[1] ?? existingIdMatch[2] ?? existingIdMatch[3])
      : "";
    const id = /^[A-Za-z][A-Za-z\d_.:-]*$/.test(existingId) && !used.has(existingId)
      ? existingId
      : createUniqueHeadingId(text, used);
    used.add(id);

    items.push({
      id,
      text,
      level: Number(match[1]) as 2 | 3,
    });
  }

  return items;
}

export function extractBlogArticleTableOfContents(
  markdown: string,
  sanitizedHtml?: string,
): BlogTableOfContentsItem[] {
  return sanitizedHtml === undefined
    ? extractTableOfContents(markdown)
    : extractTableOfContentsFromHtml(sanitizedHtml);
}

export function addBlogHeadingIds(
  html: string,
  headings: BlogTableOfContentsItem[],
): string {
  const htmlHeadings = extractTableOfContentsFromHtml(html);
  let index = 0;
  return html.replace(/<(h[23])\b([^>]*)>([\s\S]*?)<\/\1>/gi, (match, tag, attributes, content) => {
    const headingIndex = index++;
    const heading = headings[headingIndex] ?? htmlHeadings[headingIndex];
    if (!heading) return match;
    const withoutId = attributes.replace(/\s+id\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");
    return `<${tag}${withoutId} id="${heading.id}">${content}</${tag}>`;
  });
}
