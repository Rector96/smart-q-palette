import sanitizeHtml from "sanitize-html";
import {
  BLOG_RICH_ALLOWED_ATTRIBUTES,
  BLOG_RICH_ALLOWED_TAGS,
  getBlogRichStyleRules,
  getBlogWordHeadingLevel,
} from "./blog-rich-content-policy";

export function sanitizeBlogRichContentForServer(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: BLOG_RICH_ALLOWED_TAGS,
    allowedAttributes: BLOG_RICH_ALLOWED_ATTRIBUTES,
    allowedSchemes: ["http", "https", "mailto", "tel"],
    allowedSchemesByTag: { img: ["http", "https"] },
    allowProtocolRelative: false,
    allowedStyles: { "*": getBlogRichStyleRules() },
    transformTags: {
      p: (_tagName, attributes) => {
        const level = getBlogWordHeadingLevel(attributes.class, attributes.style);
        return {
          tagName: level ? `h${level === 1 ? 2 : level}` : "p",
          attribs: attributes,
        };
      },
      h1: "h2",
      a: (tagName, attributes) => ({
        tagName,
        attribs: attributes.target === "_blank"
          ? { ...attributes, rel: "noopener noreferrer" }
          : attributes,
      }),
      img: (tagName, attributes) => {
        const src = attributes.src;
        if (!src) return { tagName, attribs: attributes };

        try {
          if (!/^https?:\/\//i.test(src)) {
            delete attributes.src;
            return { tagName, attribs: attributes };
          }
          const parsed = new URL(src);
          if (
            !["http:", "https:"].includes(parsed.protocol) ||
            !parsed.hostname ||
            parsed.username ||
            parsed.password
          ) {
            delete attributes.src;
          }
        } catch {
          delete attributes.src;
        }

        return { tagName, attribs: attributes };
      },
    },
  });
}
