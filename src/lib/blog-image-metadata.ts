
export type BlogImageAlignment = "left" | "center" | "right";

export interface BlogImageSettings {
  width: 25 | 50 | 75 | 100;
  align: BlogImageAlignment;
  caption: string;
  title: string;
}

const PREFIX = "rockcbt-image:v1:";

const DEFAULT_SETTINGS: BlogImageSettings = {
  width: 100,
  align: "center",
  caption: "",
  title: "",
};

function normalizeWidth(value: unknown): BlogImageSettings["width"] {
  const width = Number(value);
  if (width === 25 || width === 50 || width === 75 || width === 100) {
    return width;
  }
  return 100;
}

function normalizeAlignment(value: unknown): BlogImageAlignment {
  if (value === "left" || value === "right" || value === "center") {
    return value;
  }
  return "center";
}

/**
 * Reads ROCKCBT image metadata while preserving ordinary Markdown titles.
 */
export function parseBlogImageMetadata(
  rawTitle?: string | null,
): BlogImageSettings {
  if (!rawTitle?.startsWith(PREFIX)) {
    return { ...DEFAULT_SETTINGS, title: rawTitle ?? "" };
  }

  try {
    const parsed: unknown = JSON.parse(
      decodeURIComponent(rawTitle.slice(PREFIX.length)),
    );

    if (!parsed || typeof parsed !== "object") {
      return { ...DEFAULT_SETTINGS };
    }

    const data = parsed as Record<string, unknown>;

    return {
      width: normalizeWidth(data.width),
      align: normalizeAlignment(data.align),
      caption: typeof data.caption === "string" ? data.caption : "",
      title: typeof data.title === "string" ? data.title : "",
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

/**
 * Encodes image presentation settings into a Markdown-compatible title.
 */
export function encodeBlogImageMetadata(
  settings: Partial<BlogImageSettings>,
): string {
  const normalized: BlogImageSettings = {
    width: normalizeWidth(settings.width),
    align: normalizeAlignment(settings.align),
    caption: settings.caption ?? "",
    title: settings.title ?? "",
  };

  return (
    PREFIX +
    encodeURIComponent(JSON.stringify(normalized))
  );
}

/**
 * Returns layout styles shared by the editor and public article renderer.
 */
export function getBlogImageLayoutStyle(
  settings: Pick<BlogImageSettings, "width" | "align">,
): React.CSSProperties {
  const alignment = normalizeAlignment(settings.align);

  return {
    display: "block",
    width: `${normalizeWidth(settings.width)}%`,
    maxWidth: "100%",
    marginLeft: alignment === "right" ? "auto" : alignment === "center" ? "auto" : "0",
    marginRight: alignment === "left" ? "auto" : alignment === "center" ? "auto" : "0",
  };
}
