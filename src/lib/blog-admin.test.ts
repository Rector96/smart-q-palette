import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BlogEditorDraft } from "@/components/blog/BlogArticleEditor";

const supabaseMocks = vi.hoisted(() => ({
  from: vi.fn(),
  insert: vi.fn(),
  select: vi.fn(),
  single: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: supabaseMocks.from,
  },
}));

import { saveBlogDraft } from "./blog-admin";

function createDraft(
  contentMarkdown: string,
  contentHtml: string,
): BlogEditorDraft {
  return {
    title: "Test article",
    slug: "test-article",
    excerpt: "",
    content_markdown: contentMarkdown,
    content_html: contentHtml,
    seo_title: "",
    seo_description: "",
    author_name: "Test author",
    reviewer_name: "",
    reviewed_at: "",
    category_id: "",
    cover_image_path: "",
    cover_image_alt: "",
    cover_image_width: 100,
    cover_image_alignment: "center",
    cover_image_caption: "",
  };
}

describe("saveBlogDraft rich content", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    supabaseMocks.from.mockReturnValue({ insert: supabaseMocks.insert });
    supabaseMocks.insert.mockReturnValue({ select: supabaseMocks.select });
    supabaseMocks.select.mockReturnValue({ single: supabaseMocks.single });
    supabaseMocks.single.mockResolvedValue({
      data: { id: "saved-post" },
      error: null,
    });
  });

  it("saves HTML-only content after sanitizing it", async () => {
    await expect(
      saveBlogDraft(createDraft("", "<h2>Rich lesson</h2><p>Body</p>"), "user-id"),
    ).resolves.toBe("saved-post");

    const payload = supabaseMocks.insert.mock.calls[0][0];
    expect(payload.content_markdown).toBe("");
    expect(payload.content_html).toContain("<h2>Rich lesson</h2>");
    expect(payload.reading_time_minutes).toBe(1);
  });

  it("saves Markdown-only content and keeps HTML absent", async () => {
    await expect(
      saveBlogDraft(createDraft("## Markdown lesson\n\nBody", ""), "user-id"),
    ).resolves.toBe("saved-post");

    const payload = supabaseMocks.insert.mock.calls[0][0];
    expect(payload.content_markdown).toBe("## Markdown lesson\n\nBody");
    expect(payload.content_html).toBeNull();
  });
});
