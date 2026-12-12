import { useEffect, useState } from "react";
import { toast } from "sonner";
import BlogHomePage from "@/components/blog/BlogHomePage";
import { loadPublishedBlogData } from "@/lib/blog-admin";
import type { BlogCategory, BlogPostWithCategory } from "@/lib/blog-types";

export default function PublicBlogPage() {
  const [posts, setPosts] = useState<BlogPostWithCategory[]>([]);
  const [categories, setCategories] = useState<BlogCategory[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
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

  return <BlogHomePage posts={posts} categories={categories} loading={loading} />;
}
