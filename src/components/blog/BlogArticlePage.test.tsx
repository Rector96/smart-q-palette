import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { StaticRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import BlogArticlePage from "./BlogArticlePage";
import type { BlogPostWithCategory } from "@/lib/blog-types";

function createPost(contentHtml: string | null, contentMarkdown: string): BlogPostWithCategory {
  return {
    id: "post-id",
    category_id: null,
    title: "Test article",
    slug: "test-article",
    excerpt: "Test excerpt",
    content_markdown: contentMarkdown,
    content_html: contentHtml,
    status: "published",
    featured: false,
    author_name: "Test author",
    reviewer_name: null,
    reviewed_at: null,
    cover_image_path: null,
    cover_image_alt: null,
    cover_image_width: 100,
    cover_image_alignment: "center",
    cover_image_caption: null,
    seo_title: null,
    seo_description: null,
    canonical_url: null,
    tags: [],
    reading_time_minutes: 1,
    interactive_quiz: null,
    resources: [],
    published_at: null,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    category: null,
  };
}

function renderArticle(post: BlogPostWithCategory): Document {
  vi.stubGlobal("document", undefined);
  let markup = "";
  try {
    markup = renderToStaticMarkup(
      createElement(
        StaticRouter,
        { location: `/blog/${post.slug}` },
        createElement(BlogArticlePage, { post }),
      ),
    );
  } finally {
    vi.unstubAllGlobals();
  }
  return new DOMParser().parseFromString(markup, "text/html");
}

describe("BlogArticlePage", () => {
  it("renders the HTML-only headings targeted by its table of contents", () => {
    const document = renderArticle(
      createPost("<h2 id=\"old\">HTML heading</h2><h3></h3>", "## Different Markdown heading"),
    );
    const links = Array.from(
      document.querySelectorAll('nav[aria-label="Table of contents"] a'),
    ).slice(0, 2);

    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "#old",
      "#section",
    ]);
    expect(document.querySelector("#old")?.textContent).toBe("HTML heading");
    expect(document.querySelector("#section")?.tagName).toBe("H3");
    expect(document.querySelector("#different-markdown-heading")).toBeNull();
  });

  it("renders Markdown-only articles and matching TOC targets", () => {
    const document = renderArticle(createPost(null, "## Markdown heading\n\nArticle text."));

    expect(document.querySelector('nav[aria-label="Table of contents"] a')?.getAttribute("href"))
      .toBe("#markdown-heading");
    expect(document.querySelector("#markdown-heading")?.textContent).toBe("Markdown heading");
    expect(document.body.textContent).toContain("Article text.");
  });

  it("falls back to Markdown when sanitized HTML has no usable article content", () => {
    const document = renderArticle(
      createPost(
        '<img src="javascript:alert(1)" alt="Unsafe image">',
        "## Markdown fallback\n\nFallback article text.",
      ),
    );

    expect(document.querySelector('nav[aria-label="Table of contents"] a')?.getAttribute("href"))
      .toBe("#markdown-fallback");
    expect(document.querySelector("#markdown-fallback")?.textContent).toBe("Markdown fallback");
    expect(document.body.textContent).toContain("Fallback article text.");
    expect(document.querySelector('img[src^="javascript:"]')).toBeNull();
  });
});
