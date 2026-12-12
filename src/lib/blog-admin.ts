import { supabase } from "@/integrations/supabase/client";
import type { BlogCategory, BlogPost, BlogPostWithCategory } from "@/lib/blog-types";
import type { BlogEditorDraft } from "@/components/blog/BlogArticleEditor";
import { estimateReadingTime, slugifyHeading } from "@/lib/blog-utils";

export async function loadAdminBlogData(): Promise<{ posts: BlogPostWithCategory[]; categories: BlogCategory[] }> {
  const [postsResult, categoriesResult] = await Promise.all([
    supabase.from("blog_posts").select("*").order("updated_at", { ascending: false }),
    supabase.from("blog_categories").select("*").order("display_order", { ascending: true }),
  ]);
  if (postsResult.error) throw postsResult.error;
  if (categoriesResult.error) throw categoriesResult.error;
  const categories = (categoriesResult.data ?? []) as BlogCategory[];
  const categoryById = new Map(categories.map((category) => [category.id, category]));
  const posts = ((postsResult.data ?? []) as BlogPost[]).map((post) => ({
    ...post,
    category: post.category_id ? (() => {
      const category = categoryById.get(post.category_id);
      return category ? { id: category.id, name: category.name, slug: category.slug } : null;
    })() : null,
  }));
  return { posts, categories };
}

export async function loadBlogPostForAdmin(id: string): Promise<BlogPost> {
  const { data, error } = await supabase.from("blog_posts").select("*").eq("id", id).single();
  if (error) throw error;
  return data as BlogPost;
}

export async function saveBlogDraft(
  draft: BlogEditorDraft,
  userId: string,
  postId?: string,
): Promise<string> {
  const title = draft.title.trim();
  const slug = slugifyHeading(draft.slug || title);
  if (!title || !slug || !draft.content_markdown.trim()) {
    throw new Error("Add an article title, URL slug and article content before saving.");
  }
  const payload = {
    title,
    slug,
    excerpt: draft.excerpt.trim(),
    content_markdown: draft.content_markdown,
    author_name: draft.author_name.trim() || "ROCKCBT Editorial Team",
    seo_title: draft.seo_title.trim() || null,
    seo_description: draft.seo_description.trim() || null,
    reading_time_minutes: estimateReadingTime(draft.content_markdown),
    status: "draft" as const,
    updated_by: userId,
  };
  if (postId) {
    const { error } = await supabase.from("blog_posts").update(payload).eq("id", postId);
    if (error) throw error;
    return postId;
  }
  const { data, error } = await supabase.from("blog_posts").insert({ ...payload, created_by: userId }).select("id").single();
  if (error) throw error;
  return data.id;
}

export async function addBlogCategory(name: string): Promise<void> {
  const slug = slugifyHeading(name);
  if (!slug) throw new Error("Enter a valid category name.");
  const { error } = await supabase.from("blog_categories").insert({ name: name.trim(), slug });
  if (error) throw error;
}

export async function setBlogCategoryActive(category: BlogCategory): Promise<void> {
  const { error } = await supabase.from("blog_categories").update({ is_active: !category.is_active }).eq("id", category.id);
  if (error) throw error;
}

export async function archiveBlogPost(post: BlogPostWithCategory): Promise<void> {
  const { error } = await supabase.from("blog_posts").update({ status: "archived" }).eq("id", post.id);
  if (error) throw error;
}
