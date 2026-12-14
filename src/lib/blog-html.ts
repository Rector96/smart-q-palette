const ALLOWED_TAGS = new Set(["P","H1","H2","H3","H4","H5","H6","STRONG","B","EM","I","U","S","UL","OL","LI","BLOCKQUOTE","PRE","CODE","A","TABLE","THEAD","TBODY","TFOOT","TR","TH","TD","HR","BR","FIGURE","IMG","FIGCAPTION","SPAN","DIV"]);
const ALLOWED_ATTRS = new Set(["href","target","rel","src","alt","title","id","width","height","colspan","rowspan","scope","style"]);
const SAFE_STYLE_PROPERTIES = new Set(["text-align","color","background-color","font-weight","font-style","text-decoration","vertical-align","width","max-width","height","border","border-collapse","padding","margin-left","margin-right","margin-top","margin-bottom","display","border-radius","font-size"]);

function safeUrl(value: string, image = false): string | null {
  const url = value.trim();
  if (/^(https?:\/\/|mailto:|\/|#)/i.test(url) && (!image || /^https:\/\//i.test(url))) return url;
  return null;
}

function cleanStyle(value: string): string {
  return value.split(";").map((part) => {
    const separator = part.indexOf(":");
    if (separator < 1) return "";
    const property = part.slice(0, separator).trim().toLowerCase();
    const setting = part.slice(separator + 1).trim();
    if (!SAFE_STYLE_PROPERTIES.has(property) || /url\s*\(|expression|javascript:/i.test(setting)) return "";
    return `${property}:${setting}`;
  }).filter(Boolean).join(";");
}

/** Allowlist sanitizer for rich article HTML pasted from office applications. */
export function sanitizeBlogHtml(html: string): string {
  if (typeof DOMParser === "undefined") return "";
  const parsed = new DOMParser().parseFromString(html, "text/html");
  const headingCounts = new Map<string, number>();
  const clean = (node: Node): void => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType !== 1) continue;
      const element = child as HTMLElement;
      if (!ALLOWED_TAGS.has(element.tagName)) {
        clean(element);
        element.replaceWith(...Array.from(element.childNodes));
        continue;
      }
      for (const attribute of Array.from(element.attributes)) {
        const name = attribute.name.toLowerCase();
        if (!ALLOWED_ATTRS.has(name) || name.startsWith("on")) {
          element.removeAttribute(attribute.name);
          continue;
        }
        if (name === "href" || name === "src") {
          const url = safeUrl(attribute.value, name === "src");
          if (url) element.setAttribute(name, url);
          else element.removeAttribute(name);
        }
        if (name === "style") {
          const style = cleanStyle(attribute.value);
          if (style) element.setAttribute("style", style);
          else element.removeAttribute("style");
        }
      }
      if (element.tagName === "H2" || element.tagName === "H3") {
        const base = element.textContent?.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9\s-]/g, "").trim().replace(/\s+/g, "-").replace(/-+/g, "-") || "section";
        const count = headingCounts.get(base) ?? 0;
        headingCounts.set(base, count + 1);
        element.setAttribute("id", count === 0 ? base : base + "-" + (count + 1));
      }
      if (element.tagName === "A") {
        element.setAttribute("rel", "noopener noreferrer");
        if (element.getAttribute("target") === "_blank") element.setAttribute("rel", "noopener noreferrer");
      }
      if (element.tagName === "TABLE" && !element.hasAttribute("style")) {
        element.setAttribute("style", "width:100%;border-collapse:collapse;margin:1.5rem 0");
      }
      if (element.tagName === "TH" || element.tagName === "TD") {
        if (!element.hasAttribute("style")) element.setAttribute("style", "border:1px solid #d1d5db;padding:0.5rem;vertical-align:top");
      }
      if (element.tagName === "IMG") {
        element.setAttribute("loading", "lazy");
        element.setAttribute("decoding", "async");
      }
      clean(element);
    }
  };
  clean(parsed.body);
  return parsed.body.innerHTML;
}

export function isRichBlogHtml(content: string): boolean {
  return /<(?:p|h[1-6]|ul|ol|table|figure|blockquote|div)\b/i.test(content);
}
