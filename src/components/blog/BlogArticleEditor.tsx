import { useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { BlogImage } from "@/lib/blog-image-extension";
import {
  encodeBlogImageMetadata,
  parseBlogImageMetadata,
} from "@/lib/blog-image-metadata";
import { Markdown } from "@tiptap/markdown";
import { TableKit } from "@tiptap/extension-table";
import FontSize from "@tiptap/extension-text-style/font-size";
import BackgroundColor from "@tiptap/extension-text-style/background-color";
import Color from "@tiptap/extension-color";
import FontFamily from "@tiptap/extension-font-family";
import TextAlign from "@tiptap/extension-text-align";
import {
  Bold,
  BookOpen,
  Code,
  Eye,
  FileText,
  Heading2,
  ImagePlus,
  Italic,
  Link as LinkIcon,
  List,
  ListOrdered,
  Minus,
  PencilLine,
  Quote,
  Redo2,
  Search,
  Table as TableIcon,
  Underline as UnderlineIcon,
  Undo2,
  Unlink,
  Upload,
  Trash2,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { BlogCategory } from "@/lib/blog-types";
import {
  countBlogWords,
  estimateReadingTime,
  formatPlainTextArticleMarkdown,
  slugifyHeading,
} from "@/lib/blog-utils";
import {
  BlogTable,
  BlogTableCell,
  BlogTableHeader,
  BlogTableRow,
  BlogTextStyle,
} from "@/lib/blog-editor-extensions";
import {
  hasBlogPostContent,
  sanitizeBlogRichContent,
} from "@/lib/blog-rich-content";
import {
  matchPastedBlogImageFiles,
  uploadAndCommitPastedBlogImages,
} from "@/lib/blog-image-upload";

export interface BlogEditorDraft {
  title: string;
  slug: string;
  excerpt: string;
  content_markdown: string;
  content_html: string;
  seo_title: string;
  seo_description: string;
  author_name: string;
  reviewer_name: string;
  reviewed_at: string;
  category_id: string;
  cover_image_path: string;
  cover_image_alt: string;
  cover_image_width: 25 | 50 | 75 | 100;
  cover_image_alignment: "left" | "center" | "right";
  cover_image_caption: string;
}

export const emptyBlogEditorDraft: BlogEditorDraft = {
  title: "",
  slug: "",
  excerpt: "",
  content_markdown: "",
  content_html: "",
  seo_title: "",
  seo_description: "",
  author_name: "ROCKCBT Editorial Team",
  reviewer_name: "",
  reviewed_at: "",
  category_id: "",
  cover_image_path: "",
  cover_image_alt: "",
  cover_image_width: 100,
  cover_image_alignment: "center",
  cover_image_caption: "",
};

interface BlogArticleEditorProps {
  initialDraft?: Partial<BlogEditorDraft>;
  categories?: BlogCategory[];
  onDraftChange?: (draft: BlogEditorDraft) => void;
  onSave?: (draft: BlogEditorDraft) => void;
  onUploadCover?: (file: File) => Promise<string>;
  onUploadImage?: (file: File) => Promise<string>;
  getCoverUrl?: (path: string) => string;
  saving?: boolean;
  uploading?: boolean;
}

type EditorView = "write" | "preview";

const imageExtensions = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
];

function ToolbarButton({
  label,
  active,
  disabled,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Button
      type="button"
      size="sm"
      variant={active ? "secondary" : "ghost"}
      disabled={disabled}
      title={label}
      aria-label={label}
      onClick={onClick}
      className="h-9 w-9 p-0"
    >
      {children}
    </Button>
  );
}

export default function BlogArticleEditor({
  initialDraft,
  categories = [],
  onDraftChange,
  onSave,
  onUploadCover,
  onUploadImage,
  getCoverUrl,
  saving = false,
  uploading = false,
}: BlogArticleEditorProps) {
  const [draft, setDraft] = useState<BlogEditorDraft>({
    ...emptyBlogEditorDraft,
    ...initialDraft,
    content_markdown: formatPlainTextArticleMarkdown(initialDraft?.content_markdown ?? ""),
  });
  const [view, setView] = useState<EditorView>("write");
  const [imageAlt, setImageAlt] = useState("");
  const [selectedImage, setSelectedImage] = useState(false);
  const [imageWidth, setImageWidth] = useState<25 | 50 | 75 | 100>(100);
  const [imageAlignment, setImageAlignment] = useState<"left" | "center" | "right">("center");
  const [imageCaption, setImageCaption] = useState("");
  const [imageTitle, setImageTitle] = useState("");
  const [selectedImageAlt, setSelectedImageAlt] = useState("");
  const inlineImageInput = useRef<HTMLInputElement>(null);
  const coverImageInput = useRef<HTMLInputElement>(null);
  const imageUploadRef = useRef(onUploadImage);
  const imageUrlRef = useRef(getCoverUrl);
  const editorRef = useRef<ReturnType<typeof useEditor>>(null);
  const sanitizedContentHtml = useMemo(
    () => draft.content_html ? sanitizeBlogRichContent(draft.content_html) : "",
    [draft.content_html],
  );
  const hasSafeHtmlContent = useMemo(
    () => Boolean(sanitizedContentHtml && hasBlogPostContent("", sanitizedContentHtml)),
    [sanitizedContentHtml],
  );

  imageUploadRef.current = onUploadImage;
  imageUrlRef.current = getCoverUrl;

  const editor = useEditor({
    extensions: [
      StarterKit,
     BlogImage.configure({
  inline: false,
  allowBase64: false,
}),
      TableKit.configure({
        table: false,
        tableRow: false,
        tableCell: false,
        tableHeader: false,
      }),
      BlogTable,
      BlogTableRow,
      BlogTableCell,
      BlogTableHeader,
      BlogTextStyle,
      FontSize,
      Color,
      BackgroundColor,
      FontFamily,
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      Markdown,
    ],
    content: hasSafeHtmlContent ? sanitizedContentHtml : draft.content_markdown,
    contentType: hasSafeHtmlContent ? "html" : "markdown",
    immediatelyRender: false,
    editorProps: {
      attributes: {
        class:
          "tiptap min-h-[500px] w-full max-w-none px-4 py-5 text-sm leading-7 outline-none sm:px-6 [&_h1]:mb-4 [&_h1]:mt-7 [&_h1]:text-3xl [&_h1]:font-bold [&_h2]:mb-3 [&_h2]:mt-7 [&_h2]:text-2xl [&_h2]:font-bold [&_h3]:mb-2 [&_h3]:mt-5 [&_h3]:text-xl [&_h3]:font-semibold [&_p]:my-3 [&_ul]:my-3 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:my-3 [&_ol]:list-decimal [&_ol]:pl-6 [&_blockquote]:my-4 [&_blockquote]:border-l-4 [&_blockquote]:border-primary [&_blockquote]:pl-4 [&_blockquote]:italic [&_pre]:my-4 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:bg-muted [&_pre]:p-4 [&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_table]:my-5 [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-border [&_td]:p-2 [&_th]:border [&_th]:border-border [&_th]:bg-muted [&_th]:p-2 [&_img]:my-5 [&_img]:h-auto [&_img]:max-w-full [&_img]:rounded-lg",
      },
      transformPastedHTML: sanitizeBlogRichContent,
      handlePaste: (_view, event) => {
        const clipboard = event.clipboardData;
        if (!clipboard) return false;

        const html = clipboard?.getData("text/html");
        const files = Array.from(clipboard.items)
          .filter((item) => item.kind === "file")
          .map((item) => item.getAsFile())
          .filter((file): file is File => Boolean(file && imageExtensions.includes(file.type)));
        const uploadImage = imageUploadRef.current;
        const getImageUrl = imageUrlRef.current;

        if (!html) {
          if (!files.length) return false;
          event.preventDefault();
          if (!uploadImage || !getImageUrl) {
            console.error("Could not paste article images: image uploads are unavailable.");
            return true;
          }

          void uploadAndCommitPastedBlogImages(
            files,
            files.length,
            uploadImage,
            getImageUrl,
            (publicUrls) => {
              const pastedDocument = new DOMParser().parseFromString("<div></div>", "text/html");
              publicUrls.forEach((publicUrl, index) => {
                const image = pastedDocument.createElement("img");
                image.src = publicUrl;
                image.alt = files[index]?.name.replace(/\.[^.]+$/, "") ?? "Pasted article image";
                pastedDocument.body.firstElementChild?.append(image);
              });
              editorRef.current
                ?.chain()
                .focus()
                .insertContent(sanitizeBlogRichContent(pastedDocument.body.innerHTML))
                .run();
            },
          ).catch((error) => {
            console.error("Could not paste article images.", error);
          });
          return true;
        }

        if (!/<img\b/i.test(html)) return false;
        const pastedDocument = new DOMParser().parseFromString(html, "text/html");
        const pastedImages = Array.from(pastedDocument.querySelectorAll("img"));
        const localImages = pastedImages.filter((image) => {
          const src = image.getAttribute("src") ?? "";
          return !/^https?:\/\//i.test(src);
        });
        if (!localImages.length) return false;

        event.preventDefault();
        if (!files.length || localImages.length !== files.length || !uploadImage || !getImageUrl) {
          console.error("Could not paste article images: each local image must have a matching upload.");
          return true;
        }

        void matchPastedBlogImageFiles(
          localImages.map((image) => image.getAttribute("src") ?? ""),
          files,
        )
          .then((fileIndexes) => {
            if (!fileIndexes) {
              console.error("Could not paste article images: local images could not be matched unambiguously.");
              return;
            }

            const matchedFiles = fileIndexes.map((fileIndex) => files[fileIndex]);
            return uploadAndCommitPastedBlogImages(
              matchedFiles,
              localImages.length,
              uploadImage,
              getImageUrl,
              (publicUrls) => {
                localImages.forEach((image, index) => {
                  image.setAttribute("src", publicUrls[index]);
                });
                editorRef.current
                  ?.chain()
                  .focus()
                  .insertContent(sanitizeBlogRichContent(pastedDocument.body.innerHTML))
                  .run();
              },
            );
          })
          .catch((error) => {
            console.error("Could not paste article images.", error);
          });
        return true;
      },
    },
    onUpdate: ({ editor: updatedEditor }) => {
      const markdown =
        updatedEditor.getMarkdown();
      const html = updatedEditor.getHTML();

      setDraft((current) => ({
        ...current,
        content_markdown: markdown,
        content_html: html,
      }));
    },
  });
  editorRef.current = editor;

 useEffect(() => {
  onDraftChange?.(draft);
}, [draft, onDraftChange]);

useEffect(() => {
  if (!editor) return;

  const syncSelectedImage = () => {
    const active = editor.isActive("image");
    setSelectedImage(active);

    if (!active) return;

    const attributes = editor.getAttributes("image");
    const settings = parseBlogImageMetadata(attributes.title);

    setImageWidth(settings.width);
    setImageAlignment(settings.align);
    setImageCaption(settings.caption);
    setImageTitle(settings.title);
    setSelectedImageAlt(attributes.alt ?? "");
  };

  editor.on("selectionUpdate", syncSelectedImage);
  editor.on("transaction", syncSelectedImage);
  syncSelectedImage();

  return () => {
    editor.off("selectionUpdate", syncSelectedImage);
    editor.off("transaction", syncSelectedImage);
  };
}, [editor]);

  const readingTime = useMemo(
    () => estimateReadingTime(hasSafeHtmlContent ? sanitizedContentHtml : draft.content_markdown),
    [draft.content_markdown, hasSafeHtmlContent, sanitizedContentHtml],
  );

  const wordCount = useMemo(
    () => countBlogWords(
      hasSafeHtmlContent ? "" : draft.content_markdown,
      hasSafeHtmlContent ? sanitizedContentHtml : "",
    ),
    [draft.content_markdown, hasSafeHtmlContent, sanitizedContentHtml],
  );

  const update = <K extends keyof BlogEditorDraft>(
    key: K,
    value: BlogEditorDraft[K],
  ) => {
    setDraft((current) => ({ ...current, [key]: value }));
  };

  const updateTitle = (value: string) => {
    setDraft((current) => ({
      ...current,
      title: value,
      slug: current.slug || slugifyHeading(value),
    }));
  };
  const applyImageSettings = (
    changes: {
      width?: 25 | 50 | 75 | 100;
      align?: "left" | "center" | "right";
      caption?: string;
      title?: string;
      alt?: string;
    },
  ) => {
    if (!editor || !editor.isActive("image")) return;

    const nextSettings = {
      width: changes.width ?? imageWidth,
      align: changes.align ?? imageAlignment,
      caption: changes.caption ?? imageCaption,
      title: changes.title ?? imageTitle,
    };

    editor
      .chain()
      .focus()
      .updateAttributes("image", {
        alt: changes.alt ?? selectedImageAlt,
        title: encodeBlogImageMetadata(nextSettings),
      })
      .run();
  };
  const uploadCover = async (file?: File) => {
    if (!file || !onUploadCover) return;

    try {
      const path = await onUploadCover(file);
      update("cover_image_path", path);

      if (!draft.cover_image_alt.trim()) {
        update(
          "cover_image_alt",
          draft.title.trim()
            ? `${draft.title} cover image`
            : "Article cover image",
        );
      }
    } catch {
      // The page-level upload handler displays the error.
    }
  };

  const uploadInlineImage = async (file?: File) => {
    if (!file || !onUploadImage || !getCoverUrl || !editor) return;

    if (!imageExtensions.includes(file.type)) {
      return;
    }

    try {
      const path = await onUploadImage(file);
      const src = getCoverUrl(path);
      const alt =
        imageAlt.trim() ||
        (draft.title.trim()
          ? `${draft.title} article image`
          : "Article image");

            editor
        .chain()
        .focus()
        .setImage({
          src,
          alt,
          title: encodeBlogImageMetadata({
            width: 100,
            align: "center",
            caption: "",
            title: "",
          }),
        })
        .run();

      setImageAlt("");
    } catch {
      // The page-level upload handler displays the error.
    }
  };

  const insertLink = () => {
    if (!editor) return;

    const existing = editor.getAttributes("link").href as
      | string
      | undefined;

    const url = window.prompt(
      "Enter the link URL:",
      existing || "https://",
    );

    if (url === null) return;

    if (!url.trim()) {
      editor.chain().focus().unsetLink().run();
      return;
    }

    if (!/^https?:\/\/|^mailto:|^\/|^#/i.test(url.trim())) {
      window.alert("Enter a valid HTTPS, email or relative URL.");
      return;
    }

    editor
      .chain()
      .focus()
      .extendMarkRange("link")
      .setLink({ href: url.trim() })
      .run();
  };

  const canSave = Boolean(
    draft.title.trim() &&
      draft.slug.trim() &&
    hasBlogPostContent(draft.content_markdown, draft.content_html),
  );

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">
            ROCKCBT Learning Hub
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">
            Article editor
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Create structured, readable lessons for students.
          </p>
        </div>

        <div className="flex items-center gap-2 rounded-full border bg-card px-3 py-2 text-xs text-muted-foreground">
          <BookOpen className="h-4 w-4 text-primary" />
          {readingTime} min read
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-4">

<Card>
  <CardContent className="space-y-4 p-4 sm:p-6">
    <div className="space-y-2">
      <Label htmlFor="blog-title">Article title</Label>
      <Input
        id="blog-title"
        value={draft.title}
        onChange={(event) => updateTitle(event.target.value)}
        placeholder="e.g. How to Prepare for JAMB 2027"
        className="h-12 text-base font-semibold"
        maxLength={180}
      />
    </div>

    <div className="space-y-2">
      <Label htmlFor="blog-slug">Article URL slug</Label>
      <Input
        id="blog-slug"
        value={draft.slug}
        onChange={(event) => update("slug", slugifyHeading(event.target.value))}
        placeholder="how-to-prepare-for-jamb"
      />
      <p className="text-xs text-muted-foreground">
        URL preview: rockcbt.com/blog/{draft.slug || "your-article-slug"}
      </p>
    </div>

    <div className="space-y-2">
      <Label htmlFor="blog-category">Topic category</Label>
      <select
        id="blog-category"
        value={draft.category_id}
        onChange={(event) => update("category_id", event.target.value)}
        className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
      >
        <option value="">Choose a category (optional)</option>
        {categories.filter((category) => category.is_active).map((category) => (
          <option key={category.id} value={category.id}>
            {category.name}
          </option>
        ))}
      </select>
    </div>

    <div className="space-y-2">
      <Label htmlFor="blog-excerpt">Short introduction</Label>
      <Textarea
        id="blog-excerpt"
        value={draft.excerpt}
        onChange={(event) => update("excerpt", event.target.value)}
        placeholder="Summarise what students will learn."
        rows={3}
        maxLength={320}
      />
      <p className="text-right text-xs text-muted-foreground">
        {draft.excerpt.length}/320
      </p>
    </div>

    <div className="space-y-2">
      <Label htmlFor="blog-author">Author / editorial team</Label>
      <Input
        id="blog-author"
        value={draft.author_name}
        onChange={(event) => update("author_name", event.target.value)}
        maxLength={120}
      />
    </div>

    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-2">
        <Label htmlFor="blog-reviewer">Reviewed by (optional)</Label>
        <Input
          id="blog-reviewer"
          value={draft.reviewer_name}
          onChange={(event) => update("reviewer_name", event.target.value)}
          placeholder="Reviewer name"
          maxLength={120}
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="blog-reviewed-at">Review date</Label>
        <Input
          id="blog-reviewed-at"
          type="date"
          value={draft.reviewed_at}
          onChange={(event) => update("reviewed_at", event.target.value)}
        />
      </div>
    </div>
  </CardContent>
</Card>

          <Card>
            <CardContent className="space-y-4 p-4 sm:p-6">
              <div className="flex items-center gap-2">
                <ImagePlus className="h-4 w-4 text-primary" />
                <h2 className="font-semibold">Cover image</h2>
              </div>

              {draft.cover_image_path && getCoverUrl && (
                <div className={`flex w-full ${draft.cover_image_alignment === "left" ? "justify-start" : draft.cover_image_alignment === "right" ? "justify-end" : "justify-center"}`}>
                  <figure style={{ width: `${draft.cover_image_width}%`, maxWidth: "100%" }}>
                    <img
                      src={getCoverUrl(draft.cover_image_path)}
                      alt={draft.cover_image_alt || "Article cover preview"}
                      className="max-h-64 w-full rounded-xl border object-contain"
                    />
                    {draft.cover_image_caption && (
                      <figcaption className="mt-2 text-center text-sm text-muted-foreground">
                        {draft.cover_image_caption}
                      </figcaption>
                    )}
                  </figure>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  variant="outline"
                  disabled={!onUploadCover || uploading}
                  onClick={() => coverImageInput.current?.click()}
                >
                  <Upload className="mr-2 h-4 w-4" />
                  {uploading
                    ? "Uploading..."
                    : draft.cover_image_path
                      ? "Replace image"
                      : "Upload cover image"}
                </Button>

                <span className="text-xs text-muted-foreground">
                  JPEG, PNG, WebP or AVIF - maximum 5 MB
                </span>

                <input
                  ref={coverImageInput}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/avif"
                  className="hidden"
                  onChange={(event) => {
                    void uploadCover(event.target.files?.[0]);
                    event.target.value = "";
                  }}
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="blog-cover-alt">Image alternative text</Label>
                  <Input id="blog-cover-alt" value={draft.cover_image_alt}
                    onChange={(event) => update("cover_image_alt", event.target.value)}
                    placeholder="Describe the image for accessibility" maxLength={180} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="blog-cover-caption">Image caption</Label>
                  <Input id="blog-cover-caption" value={draft.cover_image_caption}
                    onChange={(event) => update("cover_image_caption", event.target.value)}
                    placeholder="Optional caption below the image" maxLength={200} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="blog-cover-width">Image width</Label>
                  <select id="blog-cover-width" className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                    value={draft.cover_image_width}
                    onChange={(event) => update("cover_image_width", Number(event.target.value) as BlogEditorDraft["cover_image_width"])}>
                    <option value={25}>25%</option><option value={50}>50%</option>
                    <option value={75}>75%</option><option value={100}>100%</option>
                  </select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="blog-cover-alignment">Image alignment</Label>
                  <select id="blog-cover-alignment" className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                    value={draft.cover_image_alignment}
                    onChange={(event) => update("cover_image_alignment", event.target.value as BlogEditorDraft["cover_image_alignment"])}>
                    <option value="left">Left</option><option value="center">Center</option><option value="right">Right</option>
                  </select>
                </div>
              </div>
              {draft.cover_image_path && (
                <Button type="button" variant="ghost" size="sm" className="text-destructive"
                  onClick={() => {
                    update("cover_image_path", "");
                    update("cover_image_caption", "");
                    update("cover_image_alt", "");
                  }}>
                  <Trash2 className="mr-2 h-4 w-4" />Remove cover image
                </Button>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardContent className="space-y-4 p-3 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-semibold">Article content</h2>
                  <p className="text-xs text-muted-foreground">
                    Rich formatting, tables, links and article images.
                  </p>
                </div>

                <div className="flex rounded-lg border bg-muted p-1">
                  <Button
                    type="button"
                    size="sm"
                    variant={view === "write" ? "secondary" : "ghost"}
                    onClick={() => setView("write")}
                  >
                    <PencilLine className="mr-1.5 h-4 w-4" />
                    Write
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={view === "preview" ? "secondary" : "ghost"}
                    onClick={() => setView("preview")}
                  >
                    <Eye className="mr-1.5 h-4 w-4" />
                    Preview
                  </Button>
                </div>
              </div>

              {view === "write" ? (
                <>
                  <div className="flex flex-wrap items-center gap-1 rounded-lg border bg-muted/40 p-2">
                    <ToolbarButton
                      label="Bold"
                      active={editor?.isActive("bold")}
                      disabled={!editor}
                      onClick={() =>
                        editor?.chain().focus().toggleBold().run()
                      }
                    >
                      <Bold className="h-4 w-4" />
                    </ToolbarButton>

                    <ToolbarButton
                      label="Italic"
                      active={editor?.isActive("italic")}
                      disabled={!editor}
                      onClick={() =>
                        editor?.chain().focus().toggleItalic().run()
                      }
                    >
                      <Italic className="h-4 w-4" />
                    </ToolbarButton>

                    <ToolbarButton
                      label="Underline"
                      active={editor?.isActive("underline")}
                      disabled={!editor}
                      onClick={() =>
                        editor?.chain().focus().toggleUnderline().run()
                      }
                    >
                      <UnderlineIcon className="h-4 w-4" />
                    </ToolbarButton>

                    <ToolbarButton
                      label="Heading 2"
                      active={editor?.isActive("heading", { level: 2 })}
                      disabled={!editor}
                      onClick={() =>
                        editor
                          ?.chain()
                          .focus()
                          .toggleHeading({ level: 2 })
                          .run()
                      }
                    >
                      <Heading2 className="h-4 w-4" />
                    </ToolbarButton>

                    <ToolbarButton
                      label="Bullet list"
                      active={editor?.isActive("bulletList")}
                      disabled={!editor}
                      onClick={() =>
                        editor?.chain().focus().toggleBulletList().run()
                      }
                    >
                      <List className="h-4 w-4" />
                    </ToolbarButton>

                    <ToolbarButton
                      label="Numbered list"
                      active={editor?.isActive("orderedList")}
                      disabled={!editor}
                      onClick={() =>
                        editor?.chain().focus().toggleOrderedList().run()
                      }
                    >
                      <ListOrdered className="h-4 w-4" />
                    </ToolbarButton>

                    <ToolbarButton
                      label="Block quote"
                      active={editor?.isActive("blockquote")}
                      disabled={!editor}
                      onClick={() =>
                        editor?.chain().focus().toggleBlockquote().run()
                      }
                    >
                      <Quote className="h-4 w-4" />
                    </ToolbarButton>

                    <ToolbarButton
                      label="Code block"
                      active={editor?.isActive("codeBlock")}
                      disabled={!editor}
                      onClick={() =>
                        editor?.chain().focus().toggleCodeBlock().run()
                      }
                    >
                      <Code className="h-4 w-4" />
                    </ToolbarButton>

                    <ToolbarButton
                      label="Insert link"
                      disabled={!editor}
                      onClick={insertLink}
                    >
                      <LinkIcon className="h-4 w-4" />
                    </ToolbarButton>

                    <ToolbarButton
                      label="Remove link"
                      disabled={!editor}
                      onClick={() =>
                        editor?.chain().focus().unsetLink().run()
                      }
                    >
                      <Unlink className="h-4 w-4" />
                    </ToolbarButton>

                    <ToolbarButton
                      label="Insert table"
                      disabled={!editor}
                      onClick={() =>
                        editor
                          ?.chain()
                          .focus()
                          .insertTable({
                            rows: 3,
                            cols: 3,
                            withHeaderRow: true,
                          })
                          .run()
                      }
                    >
                      <TableIcon className="h-4 w-4" />
                    </ToolbarButton>

                    <ToolbarButton
                      label="Horizontal divider"
                      disabled={!editor}
                      onClick={() =>
                        editor?.chain().focus().setHorizontalRule().run()
                      }
                    >
                      <Minus className="h-4 w-4" />
                    </ToolbarButton>

                    <ToolbarButton
                      label="Undo"
                      disabled={!editor?.can().undo()}
                      onClick={() => editor?.chain().focus().undo().run()}
                    >
                      <Undo2 className="h-4 w-4" />
                    </ToolbarButton>

                    <ToolbarButton
                      label="Redo"
                      disabled={!editor?.can().redo()}
                      onClick={() => editor?.chain().focus().redo().run()}
                    >
                      <Redo2 className="h-4 w-4" />
                    </ToolbarButton>
                  </div>

                  <div className="flex flex-wrap items-end gap-2 rounded-lg border bg-background p-3">
                    <div className="min-w-0 flex-1 space-y-1">
                      <Label htmlFor="inline-image-alt">
                        Article image description
                      </Label>
                      <Input
                        id="inline-image-alt"
                        value={imageAlt}
                        onChange={(event) =>
                          setImageAlt(event.target.value)
                        }
                        placeholder="Describe the image"
                        maxLength={180}
                      />
                    </div>

                    <Button
                      type="button"
                      variant="outline"
                      disabled={!onUploadImage || !getCoverUrl || uploading}
                      onClick={() => inlineImageInput.current?.click()}
                    >
                      <ImagePlus className="mr-2 h-4 w-4" />
                      {uploading ? "Uploading..." : "Insert image"}
                    </Button>

                    <input
                      ref={inlineImageInput}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/avif"
                      className="hidden"
                      onChange={(event) => {
                        void uploadInlineImage(event.target.files?.[0]);
                        event.target.value = "";
                      }}
                    />
                  </div>

                  <div className="overflow-hidden rounded-lg border bg-background">

{selectedImage && (
  <div className="space-y-3 rounded-lg border border-primary/30 bg-muted/30 p-4">
    <div className="flex items-center gap-2">
      <ImagePlus className="h-4 w-4 text-primary" />
      <h3 className="font-semibold">Selected image settings</h3>
    </div>

    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1.5">
        <Label>Image width</Label>
        <select
          className="h-10 w-full rounded-md border bg-background px-3 text-sm"
          value={imageWidth}
          onChange={(event) => {
            const width = Number(event.target.value) as 25 | 50 | 75 | 100;
            setImageWidth(width);
            applyImageSettings({ width });
          }}
        >
          <option value={25}>25%</option>
          <option value={50}>50%</option>
          <option value={75}>75%</option>
          <option value={100}>100%</option>
        </select>
      </div>

      <div className="space-y-1.5">
        <Label>Alignment</Label>
        <select
          className="h-10 w-full rounded-md border bg-background px-3 text-sm"
          value={imageAlignment}
          onChange={(event) => {
            const align = event.target.value as "left" | "center" | "right";
            setImageAlignment(align);
            applyImageSettings({ align });
          }}
        >
          <option value="left">Left</option>
          <option value="center">Center</option>
          <option value="right">Right</option>
        </select>
      </div>

      <div className="space-y-1.5 sm:col-span-2">
        <Label>Alternative text</Label>
        <Input
          value={selectedImageAlt}
          onChange={(event) => {
            setSelectedImageAlt(event.target.value);
            applyImageSettings({ alt: event.target.value });
          }}
          placeholder="Describe the image for accessibility"
          maxLength={180}
        />
      </div>

      <div className="space-y-1.5 sm:col-span-2">
        <Label>Image caption</Label>
        <Input
          value={imageCaption}
          onChange={(event) => {
            setImageCaption(event.target.value);
            applyImageSettings({ caption: event.target.value });
          }}
          placeholder="Write a caption below the image"
          maxLength={200}
        />
      </div>

      <div className="space-y-1.5 sm:col-span-2">
        <Label>Image title</Label>
        <Input
          value={imageTitle}
          onChange={(event) => {
            setImageTitle(event.target.value);
            applyImageSettings({ title: event.target.value });
          }}
          placeholder="Optional image title"
          maxLength={180}
        />
      </div>
    </div>
  </div>
)}

                    <EditorContent editor={editor} />
                  </div>

                  <p className="text-xs text-muted-foreground">
                    Tip: Select text before applying formatting. Click inside
                    a table cell to edit its contents.
                  </p>
                </>
              ) : (
                <article className="prose prose-slate min-h-[560px] max-w-none whitespace-pre-line rounded-lg border bg-background px-4 py-6 dark:prose-invert sm:px-7">
                  {draft.title && <h1>{draft.title}</h1>}
                  {draft.excerpt && <p>{draft.excerpt}</p>}

                  {hasSafeHtmlContent ? (
                    <div
                      dangerouslySetInnerHTML={{
                        __html: sanitizedContentHtml,
                      }}
                    />
                  ) : draft.content_markdown.trim() ? (
                    <ReactMarkdown>
                      {draft.content_markdown}
                    </ReactMarkdown>
                  ) : (
                    <p className="text-muted-foreground">
                      Your article preview will appear here as you write.
                    </p>
                  )}
                </article>
              )}

              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>{wordCount} words</span>
                <span>Rich formatting is saved; Markdown fallback is kept.</span>
              </div>
            </CardContent>
          </Card>
        </div>

        <aside className="space-y-4">
          <Card>
            <CardContent className="space-y-3 p-4">
              <div className="flex items-center gap-2">
                <Search className="h-4 w-4 text-primary" />
                <h2 className="font-semibold">Search appearance</h2>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="blog-seo-title">SEO title</Label>
                <Input
                  id="blog-seo-title"
                  value={draft.seo_title}
                  onChange={(event) =>
                    update("seo_title", event.target.value)
                  }
                  placeholder={draft.title || "Search result title"}
                  maxLength={70}
                />
                <p className="text-right text-xs text-muted-foreground">
                  {draft.seo_title.length}/70
                </p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="blog-seo-description">
                  SEO description
                </Label>
                <Textarea
                  id="blog-seo-description"
                  value={draft.seo_description}
                  onChange={(event) =>
                    update("seo_description", event.target.value)
                  }
                  placeholder={
                    draft.excerpt || "Describe the article for search results."
                  }
                  rows={4}
                  maxLength={170}
                />
                <p className="text-right text-xs text-muted-foreground">
                  {draft.seo_description.length}/170
                </p>
              </div>

              <div className="rounded-lg border bg-muted/40 p-3">
                <p className="text-xs text-muted-foreground">
                  Search preview
                </p>
                <p className="mt-1 text-sm font-medium text-primary">
                  {draft.seo_title || draft.title || "Your article title"}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  rockcbt.com/blog/
                  {draft.slug || "your-article-slug"}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {draft.seo_description ||
                    draft.excerpt ||
                    "Your article description will appear here."}
                </p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="space-y-3 p-4">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-primary" />
                <h2 className="font-semibold">Editorial checklist</h2>
              </div>

              <ul className="space-y-2 text-sm text-muted-foreground">
                <li>• Answer the student's main question early.</li>
                <li>• Use clear headings and practical examples.</li>
                <li>• Verify exam dates, rules and official claims.</li>
                <li>• Add a reviewer for time-sensitive guidance.</li>
                <li>• Add descriptive alternative text to images.</li>
                <li>• Check the preview before publishing.</li>
              </ul>
            </CardContent>
          </Card>

          {onSave && (
            <Button
              className="w-full"
              disabled={!canSave || saving || uploading}
              onClick={() => onSave(draft)}
            >
              {saving ? "Saving article..." : "Save draft"}
            </Button>
          )}
        </aside>
      </div>
    </div>
  );
}
