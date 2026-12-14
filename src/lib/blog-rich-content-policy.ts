export const BLOG_RICH_ALLOWED_TAGS = [
  "a", "b", "blockquote", "br", "code", "del", "div", "em", "figcaption",
  "figure", "h1", "h2", "h3", "h4", "h5", "h6", "hr", "i", "img", "li",
  "ol", "p", "pre", "s", "span", "strike", "strong", "sub", "sup", "table",
  "tbody", "td", "th", "thead", "tr", "u", "ul",
];

export const BLOG_RICH_ALLOWED_ATTRIBUTES = {
  a: ["href", "name", "rel", "target", "title"],
  h2: ["id"],
  h3: ["id"],
  img: ["alt", "height", "src", "title", "width", "style"],
  ol: ["start", "type", "style"],
  "*": ["style", "align", "colspan", "rowspan"],
};

export function isBlogRichAttributeAllowed(tagName: string, attributeName: string): boolean {
  const tagAttributes = Object.entries(BLOG_RICH_ALLOWED_ATTRIBUTES)
    .filter(([tag]) => tag !== "*" && tag === tagName.toLowerCase())
    .flatMap(([, attributes]) => attributes);
  return (
    tagAttributes.includes(attributeName) ||
    BLOG_RICH_ALLOWED_ATTRIBUTES["*"].includes(attributeName)
  );
}

const colorValue = /^(?:#[\da-f]{3,8}|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%]+\)|[a-z]{1,20}|var\(--[a-z\d-]+\))$/i;
const lengthValue = /^(?:\d+(?:\.\d+)?)(?:px|pt|em|rem|%|in|cm|mm|pc)$/i;

export const BLOG_RICH_ALLOWED_STYLES: Record<string, RegExp> = {
  "background-color": colorValue,
  border: /^(?:(?:\d+(?:\.\d+)?(?:px|pt|em|rem|in|cm|mm|pc)\s+)?(?:none|solid|dashed|dotted|double)(?:\s+(?:#[\da-f]{3,8}|rgba?\([\d\s.,%]+\)|[a-z]{1,20}))?)$/i,
  "border-collapse": /^(?:collapse|separate)$/i,
  "border-color": colorValue,
  "border-style": /^(?:none|solid|dashed|dotted|double)$/i,
  "border-width": lengthValue,
  color: colorValue,
  "font-family": /^[\w\s,"'-]+$/,
  "font-size": lengthValue,
  "font-style": /^(?:normal|italic|oblique)$/i,
  "font-weight": /^(?:normal|bold|bolder|lighter|[1-9]00)$/i,
  "line-height": /^(?:\d+(?:\.\d+)?|\d+(?:\.\d+)?(?:px|pt|em|rem|%))$/i,
  "margin-bottom": /^(?:auto|0|\d+(?:\.\d+)?(?:px|pt|em|rem|%|in|cm|mm|pc))$/i,
  "margin-left": /^(?:auto|0|\d+(?:\.\d+)?(?:px|pt|em|rem|%|in|cm|mm|pc))$/i,
  "margin-right": /^(?:auto|0|\d+(?:\.\d+)?(?:px|pt|em|rem|%|in|cm|mm|pc))$/i,
  "margin-top": /^(?:auto|0|\d+(?:\.\d+)?(?:px|pt|em|rem|%|in|cm|mm|pc))$/i,
  "max-width": lengthValue,
  padding: lengthValue,
  "padding-bottom": lengthValue,
  "padding-left": lengthValue,
  "padding-right": lengthValue,
  "padding-top": lengthValue,
  "text-align": /^(?:left|right|center|justify|start|end)$/i,
  "text-decoration": /^(?:none|underline|line-through)(?:\s+(?:underline|line-through))*$/i,
  "text-indent": lengthValue,
  "vertical-align": /^(?:baseline|sub|super|middle|top|bottom)$/i,
  width: lengthValue,
};

export function getBlogWordHeadingLevel(
  className: string | null,
  style: string | null,
): number | undefined {
  const headingClass = /\b(?:Mso)?Heading([1-6])\b/i.exec(className ?? "");
  const headingStyle = /\bmso-outline-level\s*:\s*([1-6])/i.exec(style ?? "");
  const titleClass = /\bMsoTitle\b/i.test(className ?? "");
  const level = headingClass?.[1] ?? headingStyle?.[1] ?? (titleClass ? "1" : undefined);
  return level ? Number(level) : undefined;
}

export function getBlogRichStyleRules(): Record<string, RegExp[]> {
  return Object.fromEntries(
    Object.entries(BLOG_RICH_ALLOWED_STYLES).map(([property, expression]) => [
      property,
      [expression],
    ]),
  );
}

export function getBlogRichAllowedAttributes(): string[] {
  return [...new Set(Object.values(BLOG_RICH_ALLOWED_ATTRIBUTES).flat())];
}
