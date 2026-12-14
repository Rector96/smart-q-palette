import { useCallback, useEffect, useState } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import BlogArticlePage from "@/components/blog/BlogArticlePage";
import BlogShell from "@/components/blog/BlogShell";
import { useAuth } from "@/contexts/AuthContext";
import { isBlogPostBookmarked, loadPublishedBlogPost, toggleBlogBookmark } from "@/lib/blog-admin";
import type { BlogPostWithCategory } from "@/lib/blog-types";
import { recordBlogPostView } from "@/lib/blog-analytics";

function readPrerenderedPost(slug: string): BlogPostWithCategory | null {
  if (typeof document === "undefined") return null;
  const element = document.getElementById("rockcbt-prerendered-blog-post");
  if (!element?.textContent) return null;
  try {
    const post = JSON.parse(element.textContent) as BlogPostWithCategory;
    return post?.slug === slug ? post : null;
  } catch {
    return null;
  }
}

export default function PublicBlogArticlePage() {
  const { slug = "" } = useParams<{ slug: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [post, setPost] = useState<BlogPostWithCategory | null>(() => readPrerenderedPost(slug));
  const [loading, setLoading] = useState(() => !readPrerenderedPost(slug));
  const [bookmarked, setBookmarked] = useState(false);

  useEffect(() => {
    let active = true;
    const hasPrerenderedPost = Boolean(readPrerenderedPost(slug));
    if (!hasPrerenderedPost) setLoading(true);
    loadPublishedBlogPost(slug).then((result) => {
      if (active) setPost(result);
    }).catch((error) => {
      if (active && !hasPrerenderedPost) {
        toast.error(error instanceof Error ? error.message : "Could not load this article.");
      }
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [slug]);

  useEffect(() => {
    const robots = document.querySelector('meta[name="robots"]') as HTMLMetaElement | null;
    if (robots) robots.content = loading || post ? "index, follow" : "noindex, nofollow";
    if (post) {
      document.title = (post.seo_title || post.title) + " | ROCKCBT Learning Hub";
      const description = document.querySelector('meta[name="description"]') as HTMLMetaElement | null;
      if (description) description.content = post.seo_description || post.excerpt;
      let canonical = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
      if (!canonical) {
        canonical = document.createElement("link");
        canonical.rel = "canonical";
        document.head.appendChild(canonical);
      }
      canonical.href = post.canonical_url || window.location.origin + "/blog/" + post.slug + "/";
    } else if (!loading) {
      document.title = "Article not found | ROCKCBT Learning Hub";
    }
  }, [loading, post]);

  useEffect(() => {
    if (!post) return;
    void recordBlogPostView(post.id).catch(() => {
      // Analytics must never interrupt reading if tracking is unavailable.
    });
  }, [post?.id]);

  useEffect(() => {
    let active = true;
    if (!user || !post) { setBookmarked(false); return; }
    isBlogPostBookmarked(post.id, user.id).then((value) => {
      if (active) setBookmarked(value);
    }).catch(() => {
      if (active) setBookmarked(false);
    });
    return () => { active = false; };
  }, [post, user]);

  const handleBookmark = useCallback(async () => {
    if (!user) { navigate("/auth"); return; }
    if (!post) return;
    try {
      await toggleBlogBookmark(post.id, user.id, bookmarked);
      setBookmarked((value) => !value);
      toast.success(bookmarked ? "Bookmark removed." : "Article saved to your bookmarks.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update bookmark.");
    }
  }, [bookmarked, navigate, post, user]);

  if (loading) return <main className="min-h-screen bg-background px-4 py-20"><div className="mx-auto h-64 max-w-4xl animate-pulse rounded-2xl bg-muted" /></main>;
  if (!post) return <main className="flex min-h-[70vh] flex-col items-center justify-center px-4 text-center"><h1 className="text-2xl font-bold">Article not found</h1><p className="mt-2 text-sm text-muted-foreground">This article may be unpublished or the link may be incorrect.</p><Button asChild className="mt-5"><Link to="/blog">Back to Learning Hub</Link></Button></main>;
  return <BlogShell readerMode><BlogArticlePage post={post} bookmarked={bookmarked} onBookmark={handleBookmark} /></BlogShell>;
}
