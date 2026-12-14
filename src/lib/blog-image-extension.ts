
import { mergeAttributes } from "@tiptap/core";
import Image from "@tiptap/extension-image";
import {
  encodeBlogImageMetadata,
  parseBlogImageMetadata,
} from "@/lib/blog-image-metadata";
import { NodeSelection, Plugin } from "@tiptap/pm/state";
interface MarkdownImageToken {
  href?: string;
  text?: string;
  title?: string | null;
}

interface ImageNodeAttributes {
  src?: string | null;
  alt?: string | null;
  title?: string | null;
}

function escapeMarkdownAlt(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/\]/g, "\\]");
}

function escapeMarkdownTitle(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

export const BlogImage = Image.extend({
  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          handleClick: (view, position) => {
            const { doc } = view.state;

            for (const nodePosition of [position, position - 1]) {
              if (nodePosition < 0 || nodePosition >= doc.content.size) {
                continue;
              }

              const node = doc.nodeAt(nodePosition);

              if (node?.type.name === "image") {
                view.dispatch(
                  view.state.tr.setSelection(
                    NodeSelection.create(doc, nodePosition),
                  ),
                );
                return true;
              }
            }

            return false;
          },
        },
      }),
    ];
  },
  addAttributes() {
    return {
      ...this.parent?.(),
      title: {
        default: null,
        parseHTML: (element) => element.getAttribute("title"),
        renderHTML: (attributes) =>
          attributes.title ? { title: attributes.title } : {},
      },
    };
  },

  renderHTML({ HTMLAttributes }) {
    const metadata = parseBlogImageMetadata(
      HTMLAttributes.title as string | null,
    );

    const alignment = metadata.align;
    const marginLeft =
      alignment === "right" || alignment === "center" ? "auto" : "0";
    const marginRight =
      alignment === "left" || alignment === "center" ? "auto" : "0";

    const imageAttributes = { ...HTMLAttributes };
    delete imageAttributes.title;

    return [
      "figure",
      {
        class: "blog-editor-image",
        style: [
          `width:${metadata.width}%`,
          "max-width:100%",
          `margin-left:${marginLeft}`,
          `margin-right:${marginRight}`,
          "margin-top:1.25rem",
          "margin-bottom:1.25rem",
        ].join(";"),
      },
      [
        "img",
        mergeAttributes(imageAttributes, {
          style:
            "display:block;width:100%;height:auto;max-width:100%;border-radius:0.75rem",
        }),
      ],
      ...(metadata.caption
        ? [
            [
              "figcaption",
              {
                style:
                  "margin-top:0.5rem;text-align:center;font-size:0.875rem;color:var(--muted-foreground)",
              },
              metadata.caption,
            ] as const,
          ]
        : []),
    ];
  },

  parseMarkdown(token, helpers) {
    const image = token as MarkdownImageToken;

    return {
      type: "image",
      attrs: {
        src: image.href ?? "",
        alt: image.text ?? "",
        title: image.title ?? null,
      },
    };
  },

  renderMarkdown(node) {
    const attrs = node.attrs as ImageNodeAttributes;
    const src = attrs.src ?? "";
    const alt = escapeMarkdownAlt(attrs.alt ?? "");
    const rawTitle = attrs.title ?? "";

    const metadata = parseBlogImageMetadata(rawTitle);
    const title = rawTitle.startsWith("rockcbt-image:v1:")
      ? encodeBlogImageMetadata(metadata)
      : rawTitle;

    const titlePart = title
      ? ` "${escapeMarkdownTitle(title)}"`
      : "";

    return `![${alt}](${src}${titlePart})`;
  },
});
