import { describe, expect, it, vi } from "vitest";
import { decodeHTML } from "entities";
import { Editor } from "@tiptap/core";
import { Color } from "@tiptap/extension-color";
import {
  TableKit,
} from "@tiptap/extension-table";
import BackgroundColor from "@tiptap/extension-text-style/background-color";
import FontFamily from "@tiptap/extension-font-family";
import TextAlign from "@tiptap/extension-text-align";
import FontSize from "@tiptap/extension-text-style/font-size";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import {
  BlogTable,
  BlogTableCell,
  BlogTableHeader,
  BlogTableRow,
  BlogTextStyle,
} from "./blog-editor-extensions";
import {
  addBlogHeadingIds,
  extractBlogArticleTableOfContents,
  extractTableOfContentsFromHtml,
  hasBlogPostContent,
  sanitizeBlogRichContent,
} from "./blog-rich-content";
import { sanitizeBlogRichContentForServer } from "./blog-rich-content-server";
import {
  matchPastedBlogImageFiles,
  uploadAndCommitPastedBlogImages,
  validatePastedBlogImageUploads,
} from "./blog-image-upload";
import { countBlogWords, estimateReadingTime } from "./blog-utils";

describe("blog rich content", () => {
  it("preserves common Word formatting and removes unsafe markup", () => {
    const html = sanitizeBlogRichContent(
      '<p style="text-align: center"><span style="font-family: Arial; font-size: 12pt; color: #123456">Formatted</span><script>alert(1)</script></p><a href="javascript:alert(1)">unsafe link</a>',
    );

    expect(html).toContain("text-align: center");
    expect(html).toContain("font-family: Arial");
    expect(html).toContain("font-size: 12pt");
    expect(html).toContain("color: #123456");
    expect(html).not.toContain("<script");
    expect(html).not.toContain("javascript:");
  });

  it("converts Word heading styles into semantic headings", () => {
    const html = sanitizeBlogRichContent(
      '<p class="MsoHeading2" style="font-size: 16pt">Study strategy</p>',
    );
    expect(html).toContain("<h2");
    expect(html).toContain("Study strategy</h2>");
    expect(html).toContain("font-size: 16pt");
  });

  it("converts article-body H1 headings to H2 in both sanitizers", () => {
    const input =
      '<h1>Article body heading</h1><p class="MsoHeading1">Word heading</p><p class="MsoHeading2">Section heading</p>';

    for (const html of [
      sanitizeBlogRichContent(input),
      sanitizeBlogRichContentForServer(input),
    ]) {
      expect(html).toContain("<h2>Article body heading</h2>");
      expect(html).toContain("<h2>Word heading</h2>");
      expect(html).toContain("<h2>Section heading</h2>");
      expect(html).not.toMatch(/<h1\b/i);
    }
  });
  it("applies the same HTML safety policy during SEO prerendering", () => {
    const html = sanitizeBlogRichContentForServer(
      '<p><script>alert(1)</script><span style="font-family: Arial; color: #123456; background-image: url(https://attacker.example)">Safe text</span></p><img src="data:image/png;base64,abc">',
    );

    expect(html).toContain("font-family:Arial");
    expect(html).toContain("color:#123456");
    expect(html).not.toContain("<script");
    expect(html).not.toContain("background-image");
    expect(html).not.toContain("data:image");
  });
  it("applies compatible browser and server policies to unsafe markup, URLs, and CSS", () => {
    const unsafeHtml =
      '<p src="https://images.example.test/not-an-image" onclick="alert(1)" style="color: red; background-image: url(https://attacker.example)">Safe <iframe src="https://attacker.example">embed</iframe></p><a href="javascript:alert(1)">unsafe link</a><img src="/local.png"><img src="javascript:alert(1)"><script>alert(1)</script>';
    const browserHtml = sanitizeBlogRichContent(unsafeHtml);
    const serverHtml = sanitizeBlogRichContentForServer(unsafeHtml);

    for (const html of [browserHtml, serverHtml]) {
      expect(html).not.toMatch(/<script|<iframe|onclick=|javascript:|background-image|src="\/local\.png"/i);
      expect(html).not.toContain('src="https://images.example.test/not-an-image"');
      expect(html).not.toContain("href=\"javascript:");
      expect(html).toMatch(/color:\s*red/i);
      expect(html).toContain("Safe");
    }
  });

  it("sanitizes HTML on the server when browser DOM APIs are unavailable", () => {
    vi.stubGlobal("document", undefined);
    try {
      const html = sanitizeBlogRichContent(
        '<script>alert(1)</script><img src="file:///C:/private.png" onerror="alert(1)"><p>Safe text</p>',
      );
      expect(html).not.toMatch(/<script|file:|onerror=/i);
      expect(html).toContain("<p>Safe text</p>");
      expect(hasBlogPostContent("", "<h2>HTML-only lesson</h2>")).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("keeps safe table and inline image markup", () => {
    const html = sanitizeBlogRichContent(
      '<table><tbody><tr><td colspan="2">Cell</td></tr></tbody></table><figure style="width:50%;margin-left:auto"><img src="https://images.example.test/photo.png" alt="Photo"></figure>',
    );

    expect(html).toContain('<td colspan="2">Cell</td>');
    expect(html).toContain('src="https://images.example.test/photo.png"');
    expect(html).toContain("width: 50%");
  });

  it("preserves Word formatting, tables, links, and HTTPS images in both sanitizers", () => {
    const formattedHtml =
      '<p style="text-align: center"><span style="font-family: Arial; font-size: 12pt; color: #123456; background-color: #ffff00">Formatted</span><a href="https://example.test/lesson" target="_blank"> link</a></p><table style="border-collapse: collapse"><tbody><tr><td colspan="2">Cell</td></tr></tbody></table><img src="https://images.example.test/photo.png" alt="Photo">';

    for (const html of [
      sanitizeBlogRichContent(formattedHtml),
      sanitizeBlogRichContentForServer(formattedHtml),
    ]) {
      expect(html).toContain("text-align");
      expect(html).toContain("font-family");
      expect(html).toContain("font-size");
      expect(html).toContain("background-color");
      expect(html).toContain("<table");
      expect(html).toContain('href="https://example.test/lesson"');
      expect(html).toContain('src="https://images.example.test/photo.png"');
    }
  });

  it("does not treat an empty editor paragraph as article content", () => {
    expect(hasBlogPostContent("## Markdown only", "")).toBe(true);
    expect(hasBlogPostContent("", "<p></p>")).toBe(false);
    expect(hasBlogPostContent("", "<p>Article text</p>")).toBe(true);
    expect(hasBlogPostContent("", '<img src="https://images.example.test/photo.png">')).toBe(true);
  });

  it("counts words and estimates reading time from HTML-only content", () => {
    expect(countBlogWords("", "<h2>One &amp; two</h2><p>Three</p>")).toBe(4);
    expect(countBlogWords("One two three")).toBe(3);
    expect(estimateReadingTime("<p>HTML-only lesson</p>")).toBe(1);
  });

  it("applies the same generated IDs used by the article contents list", () => {
    expect(
      addBlogHeadingIds("<h2>First</h2><h3>Second</h3>", [
        { id: "first", text: "First", level: 2 },
        { id: "second", text: "Second", level: 3 },
      ]),
    ).toBe('<h2 id="first">First</h2><h3 id="second">Second</h3>');
    expect(addBlogHeadingIds("<h2>Fallback ID</h2>", [])).toBe(
      '<h2 id="fallback-id">Fallback ID</h2>',
    );
  });

  it("extracts HTML-only headings in order and creates collision-safe slugs", () => {
    const sanitizedHtml = sanitizeBlogRichContent(
      "<h2>Exam &amp; revision</h2><h3>Quick <strong>practice</strong></h3><h2>Exam &amp; revision</h2><h2>Exam-revision-2</h2>",
    );
    const headings = extractTableOfContentsFromHtml(sanitizedHtml);

    expect(headings).toEqual([
      { id: "exam-revision", text: "Exam & revision", level: 2 },
      { id: "quick-practice", text: "Quick practice", level: 3 },
      { id: "exam-revision-2", text: "Exam & revision", level: 2 },
      { id: "exam-revision-2-2", text: "Exam-revision-2", level: 2 },
    ]);
  });

  it("uses sanitized HTML headings ahead of Markdown headings when both exist", () => {
    expect(
      extractBlogArticleTableOfContents(
        "## Markdown heading",
        "<h2>HTML heading</h2>",
      ),
    ).toEqual([{ id: "html-heading", text: "HTML heading", level: 2 }]);
    expect(extractBlogArticleTableOfContents("## Markdown heading")).toEqual([
      { id: "markdown-heading", text: "Markdown heading", level: 2 },
    ]);
  });

  it("decodes named and numeric HTML entities without browser APIs", () => {
    vi.stubGlobal("document", undefined);
    try {
      const encodedText = "R&amp;D&nbsp;&mdash; Study &copy; &rsquo; &#x4A; &#66;";
      expect(decodeHTML(encodedText)).toBe("R&D\u00a0\u2014 Study \u00a9 \u2019 J B");
      expect(
        extractTableOfContentsFromHtml(
          `<h2>${encodedText}</h2>`,
        ),
      ).toEqual([
        { id: "rd-study-j-b", text: "R&D — Study © ’ J B", level: 2 },
      ]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("aligns generated HTML heading IDs with extracted HTML-only contents", () => {
    const sanitizedHtml = sanitizeBlogRichContent(
      "<h2></h2><h2>Introduction</h2><h3>Key points</h3><h2>Introduction</h2>",
    );
    const headings = extractTableOfContentsFromHtml(sanitizedHtml);

    expect(addBlogHeadingIds(sanitizedHtml, headings)).toBe(
      '<h2 id="section"></h2><h2 id="introduction">Introduction</h2><h3 id="key-points">Key points</h3><h2 id="introduction-2">Introduction</h2>',
    );
  });

  it("avoids IDs already used outside headings", () => {
    const html =
      '<div id="introduction"></div><h2>Introduction</h2><h2>Introduction</h2>';
    const headings = extractTableOfContentsFromHtml(html);

    expect(headings.map(({ id }) => id)).toEqual(["introduction-2", "introduction-3"]);
    expect(addBlogHeadingIds(html, headings)).toBe(
      '<div id="introduction"></div><h2 id="introduction-2">Introduction</h2><h2 id="introduction-3">Introduction</h2>',
    );
  });

  it("preserves unique safe existing heading IDs and replaces duplicate IDs", () => {
    const html = '<h2 id="saved-anchor">First</h2><h3 id="saved-anchor">Second</h3>';
    const headings = extractTableOfContentsFromHtml(html);

    expect(headings.map(({ id }) => id)).toEqual(["saved-anchor", "second"]);
    expect(addBlogHeadingIds(html, headings)).toBe(
      '<h2 id="saved-anchor">First</h2><h3 id="second">Second</h3>',
    );
  });

  it("rejects incomplete or invalid pasted-image upload results", () => {
    const getPublicUrl = (path: string) => `https://images.example.test/${path}`;
    expect(() => validatePastedBlogImageUploads(["first.png"], 2, getPublicUrl)).toThrow(
      "one path per pasted image",
    );
    expect(() => validatePastedBlogImageUploads(["first.png", "blob:local"], 2, getPublicUrl))
      .toThrow("invalid storage path");
    expect(() => validatePastedBlogImageUploads(["first.png", "second.png"], 2, () => "data:image/png;base64,abc"))
      .toThrow("invalid public URL");
    expect(() => validatePastedBlogImageUploads(["first.png", "bad?path.png"], 2, getPublicUrl))
      .toThrow("invalid storage path");
    for (const invalidUrl of [
      "blob:https://images.example.test/id",
      "file:///tmp/image.png",
      "javascript:alert(1)",
      "https://images.example.test/%zz",
      "https://user:pass@images.example.test/image.png",
    ]) {
      expect(() => validatePastedBlogImageUploads(["first.png"], 1, () => invalidUrl))
        .toThrow("invalid public URL");
    }
  });

  it("does not commit pasted images when any upload fails or results are incomplete", async () => {
    const files = [
      new File(["first"], "first.png", { type: "image/png" }),
      new File(["second"], "second.png", { type: "image/png" }),
    ];
    const commit = vi.fn();
    const getPublicUrl = (path: string) => `https://images.example.test/${path}`;

    await expect(
      uploadAndCommitPastedBlogImages(
        files,
        2,
        async (file) => {
          if (file.name === "second.png") throw new Error("upload failed");
          return "first.png";
        },
        getPublicUrl,
        commit,
      ),
    ).rejects.toThrow("upload failed");
    expect(commit).not.toHaveBeenCalled();

    await expect(
      uploadAndCommitPastedBlogImages(
        files,
        2,
        async (file) => file.name === "first.png" ? "first.png" : "",
        getPublicUrl,
        commit,
      ),
    ).rejects.toThrow("invalid storage path");
    expect(commit).not.toHaveBeenCalled();
  });

  it("matches HTML-local images to clipboard files by source rather than file order", async () => {
    const makeFile = (name: string, content: string) => {
      const file = new File([content], name, { type: "image/png" });
      Object.defineProperty(file, "arrayBuffer", {
        value: async () => new TextEncoder().encode(content).buffer,
      });
      return file;
    };
    const firstFile = makeFile("first.png", "first image");
    const secondFile = makeFile("second.png", "second image");
    const firstFileDataUrl = `data:image/png;base64,${btoa("first image")}`;

    await expect(
      matchPastedBlogImageFiles(
        ["file:///C:/clipboard/second.png", firstFileDataUrl],
        [firstFile, secondFile],
      ),
    ).resolves.toEqual([1, 0]);
  });

  it("rejects ambiguous or unmatchable HTML-local image sources", async () => {
    const files = [
      new File(["first"], "same.png", { type: "image/png" }),
      new File(["second"], "same.png", { type: "image/png" }),
    ];

    await expect(
      matchPastedBlogImageFiles(["file:///C:/clipboard/same.png", "blob:local"], files),
    ).resolves.toBeNull();
  });

  it("parses and serializes common Word text styles in the editor schema", () => {
    const editor = new Editor({
      extensions: [
        StarterKit,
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
      content: '<p style="text-align: center"><span style="font-family: Arial; font-size: 12pt; color: #123456; font-weight: 700; font-style: italic; text-decoration: underline; background-color: #ffff00">Word text</span></p><table style="border-collapse: collapse"><tbody><tr><td style="background-color: #eeeeee; border: 1px solid #444">Cell</td></tr></tbody></table>',
      contentType: "html",
    });

    try {
      const savedHtml = editor.getHTML();
      expect(savedHtml).toContain('text-align: center');
      expect(savedHtml).toContain("font-family: Arial");
      expect(savedHtml).toContain("font-size: 12pt");
      expect(savedHtml).toContain("color: rgb(18, 52, 86)");
      expect(savedHtml).toContain("font-weight: 700");
      expect(savedHtml).toContain("font-style: italic");
      expect(savedHtml).toContain("text-decoration: underline");
      expect(savedHtml).toContain("background-color: rgb(255, 255, 0)");
      expect(savedHtml).toContain("background-color: rgb(238, 238, 238)");
      expect(savedHtml).toMatch(/border: 1px solid (?:#444|rgb\(68, 68, 68\))/);
      expect(editor.getMarkdown()).toContain("Word text");
    } finally {
      editor.destroy();
    }
  });
});
