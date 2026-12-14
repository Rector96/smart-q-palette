import { useEffect, useState } from "react";
import { toast } from "sonner";
import PageLoader from "@/components/PageLoader";
import BlogHomePage from "@/components/blog/BlogHomePage";
import BlogShell from "@/components/blog/BlogShell";
import { loadPublishedBlogData } from "@/lib/blog-admin";
import type { BlogCategory, BlogPostWithCategory } from "@/lib/blog-types";

export default function PublicBlogPage() {
  const [posts, setPosts] = useState<BlogPostWithCategory[]>([]);
  const [categories, setCategories] = useState<BlogCategory[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    document.title = "ROCKCBT Learning Hub | JAMB, WAEC & NECO Preparation";
    const description = document.querySelector('meta[name="description"]') as HTMLMetaElement | null;
    if (description) description.content = "Explore clear JAMB, WAEC and NECO exam guides, subject lessons and practical study strategies from ROCKCBT.";
    let active = true;
    loadPublishedBlogData().then((data) => {
      if (!active) return;
      setPosts(data.posts);
      setCategories(data.categories);
    }).catch((error) => {
      if (active) toast.error(error instanceof Error ? error.message : "The Learning Hub could not be loaded.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const robots = document.querySelector('meta[name="robots"]') as HTMLMetaElement | null;
    if (robots) robots.content = !loading && posts.length === 0 ? "noindex, follow" : "index, follow";
  }, [loading, posts.length]);

  if (loading) return <PageLoader />;

  return <BlogShell><BlogHomePage posts={posts} categories={categories} loading={loading} /></BlogShell>;
}
