import { supabase } from "@/integrations/supabase/client";
import type { BlogCategory, BlogPost, BlogPostWithCategory } from "@/lib/blog-types";
import type { BlogEditorDraft } from "@/components/blog/BlogArticleEditor";
import { estimateReadingTime, slugifyHeading } from "@/lib/blog-utils";

function attachCategories(posts: BlogPost[], categories: BlogCategory[]): BlogPostWithCategory[] {
  const categoryById = new Map(categories.map((category) => [category.id, category]));
  return posts.map((post) => {
    const category = post.category_id ? categoryById.get(post.category_id) : undefined;
    return { ...post, category: category ? { id: category.id, name: category.name, slug: category.slug } : null };
  });
}

export async function loadAdminBlogData(): Promise<{ posts: BlogPostWithCategory[]; categories: BlogCategory[] }> {
  const [postsResult, categoriesResult] = await Promise.all([
    supabase.from("blog_posts").select("*").order("updated_at", { ascending: false }),
    supabase.from("blog_categories").select("*").order("display_order", { ascending: true }),
  ]);
  if (postsResult.error) throw postsResult.error;
  if (categoriesResult.error) throw categoriesResult.error;
  const categories = (categoriesResult.data ?? []) as BlogCategory[];
  return { posts: attachCategories((postsResult.data ?? []) as BlogPost[], categories), categories };
}

export async function loadBlogPostForAdmin(id: string): Promise<BlogPost> {
  const { data, error } = await supabase.from("blog_posts").select("*").eq("id", id).single();
  if (error) throw error;
  return data as BlogPost;
}

export async function saveBlogDraft(draft: BlogEditorDraft, userId: string, postId?: string): Promise<string> {
  const title = draft.title.trim();
  const slug = slugifyHeading(draft.slug || title);
  if (!title || !slug || !draft.content_markdown.trim()) {
    throw new Error("Add an article title, URL slug and article content before saving.");
  }
  const payload = {
    title, slug, excerpt: draft.excerpt.trim(), content_markdown: draft.content_markdown,
    author_name: draft.author_name.trim() || "ROCKCBT Editorial Team",
    reviewer_name: draft.reviewer_name.trim() || null,
    reviewed_at: draft.reviewed_at ? `${draft.reviewed_at}T12:00:00.000Z` : null,
    category_id: draft.category_id || null,
    cover_image_path: draft.cover_image_path || null,
    cover_image_alt: draft.cover_image_alt.trim() || null,
    seo_title: draft.seo_title.trim() || null, seo_description: draft.seo_description.trim() || null,
    reading_time_minutes: estimateReadingTime(draft.content_markdown),
    status: "draft" as const, published_at: null, updated_by: userId,
  };
  if (postId) {
    const { data, error } = await supabase.from("blog_posts").update(payload).eq("id", postId).select("id").maybeSingle();
    if (error) throw error;
    if (!data) throw new Error("The article was not updated. Check your administrator access.");
    return postId;
  }
  const { data, error } = await supabase.from("blog_posts").insert({ ...payload, created_by: userId }).select("id").single();
  if (error) throw error;
  return data.id;
}

export async function publishBlogPost(post: BlogPostWithCategory): Promise<void> {
  if (!post.title.trim() || !post.excerpt.trim() || !post.content_markdown.trim()) {
    throw new Error("Add an article title, introduction and content before publishing.");
  }
  const { data, error } = await supabase.from("blog_posts")
    .update({ status: "published", published_at: post.published_at || new Date().toISOString() })
    .eq("id", post.id).select("id").maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("The article could not be published. Check administrator access.");
}

export async function unpublishBlogPost(post: BlogPostWithCategory): Promise<void> {
  const { data, error } = await supabase.from("blog_posts")
    .update({ status: "draft", published_at: null }).eq("id", post.id).select("id").maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("The article could not be moved back to drafts.");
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

export async function loadPublishedBlogData(): Promise<{ posts: BlogPostWithCategory[]; categories: BlogCategory[] }> {
  const [postsResult, categoriesResult] = await Promise.all([
    supabase.from("blog_posts").select("*").eq("status", "published").not("published_at", "is", null)
      .order("featured", { ascending: false }).order("published_at", { ascending: false }).limit(100),
    supabase.from("blog_categories").select("*").eq("is_active", true).order("display_order", { ascending: true }),
  ]);
  if (postsResult.error) throw postsResult.error;
  if (categoriesResult.error) throw categoriesResult.error;
  const categories = (categoriesResult.data ?? []) as BlogCategory[];
  return { posts: attachCategories((postsResult.data ?? []) as BlogPost[], categories), categories };
}

export async function loadPublishedBlogPost(slug: string): Promise<BlogPostWithCategory | null> {
  const { data, error } = await supabase.from("blog_posts").select("*").eq("slug", slug)
    .eq("status", "published").not("published_at", "is", null).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  let category: BlogPostWithCategory["category"] = null;
  if (data.category_id) {
    const result = await supabase.from("blog_categories").select("id,name,slug")
      .eq("id", data.category_id).eq("is_active", true).maybeSingle();
    if (result.error) throw result.error;
    category = result.data;
  }
  return { ...(data as BlogPost), category };
}

export async function isBlogPostBookmarked(postId: string, userId: string): Promise<boolean> {
  const { data, error } = await supabase.from("blog_bookmarks").select("post_id")
    .eq("post_id", postId).eq("user_id", userId).maybeSingle();
  if (error) throw error;
  return Boolean(data);
}

export async function toggleBlogBookmark(postId: string, userId: string, bookmarked: boolean): Promise<void> {
  if (bookmarked) {
    const { error } = await supabase.from("blog_bookmarks").delete().eq("post_id", postId).eq("user_id", userId);
    if (error) throw error;
  } else {
    const { error } = await supabase.from("blog_bookmarks").insert({ post_id: postId, user_id: userId });
    if (error) throw error;
  }
}


const BLOG_IMAGE_BUCKET = "blog-images";
const MAX_BLOG_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_BLOG_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/avif"]);

export async function uploadBlogCoverImage(file: File): Promise<string> {
  if (!ALLOWED_BLOG_IMAGE_TYPES.has(file.type)) {
    throw new Error("Choose a JPEG, PNG, WebP or AVIF image.");
  }
  if (file.size <= 0 || file.size > MAX_BLOG_IMAGE_BYTES) {
    throw new Error("The cover image must be smaller than 5 MB.");
  }
  const extensionByType: Record<string, string> = {
    "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/avif": "avif",
  };
  const objectPath = "posts/" + crypto.randomUUID() + "." + extensionByType[file.type];
  const { error } = await supabase.storage.from(BLOG_IMAGE_BUCKET).upload(objectPath, file, {
    cacheControl: "3600", upsert: false, contentType: file.type,
  });
  if (error) throw error;
  return objectPath;
}

export function getBlogCoverImageUrl(path: string): string {
  return supabase.storage.from(BLOG_IMAGE_BUCKET).getPublicUrl(path).data.publicUrl;
}
