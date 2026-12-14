import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import AdminBlogManagement from "@/components/blog/AdminBlogManagement";
import { useAuth } from "@/contexts/AuthContext";
import { addBlogCategory, archiveBlogPost, loadAdminBlogData, publishBlogPost, setBlogCategoryActive, unpublishBlogPost } from "@/lib/blog-admin";
import type { BlogCategory, BlogPostWithCategory } from "@/lib/blog-types";
import { loadBlogPostViewCounts, type BlogPostViewCount } from "@/lib/blog-analytics";

export default function AdminBlog() {
  const { user } = useAuth();
  const [posts, setPosts] = useState<BlogPostWithCategory[]>([]);
  const [categories, setCategories] = useState<BlogCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewCounts, setViewCounts] = useState<BlogPostViewCount[]>([]);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      // Article management is the primary view: an analytics RPC failure must not
      // prevent admins from loading, editing, or publishing articles.
      const data = await loadAdminBlogData();
      setPosts(data.posts);
      setCategories(data.categories);

      try {
        const counts = await loadBlogPostViewCounts();
        setViewCounts(counts);
      } catch {
        setViewCounts([]);
        toast.error("Articles loaded, but view analytics could not be loaded.");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load blog management data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const handleCreateCategory = async (name: string) => {
    try { await addBlogCategory(name); toast.success("Category created."); await refresh(); }
    catch (error) { toast.error(error instanceof Error ? error.message : "Could not create category."); }
  };

  const handleToggleCategory = async (category: BlogCategory) => {
    try { await setBlogCategoryActive(category); toast.success("Category updated."); await refresh(); }
    catch (error) { toast.error(error instanceof Error ? error.message : "Could not update category."); }
  };

  const handleArchivePost = async (post: BlogPostWithCategory) => {
    try { await archiveBlogPost(post); toast.success("Article archived."); await refresh(); }
    catch (error) { toast.error(error instanceof Error ? error.message : "Could not archive article."); }
  };

  const handlePublishPost = async (post: BlogPostWithCategory) => {
    try { await publishBlogPost(post); toast.success("Article published."); await refresh(); }
    catch (error) { toast.error(error instanceof Error ? error.message : "Could not publish article."); }
  };

  const handleUnpublishPost = async (post: BlogPostWithCategory) => {
    try { await unpublishBlogPost(post); toast.success("Article moved back to drafts."); await refresh(); }
    catch (error) { toast.error(error instanceof Error ? error.message : "Could not unpublish article."); }
  };

  if (!user) return null;
  return <AdminBlogManagement posts={posts} categories={categories} viewCounts={viewCounts} loading={loading}
    onCreateCategory={(name) => { void handleCreateCategory(name); }}
    onToggleCategory={(category) => { void handleToggleCategory(category); }}
    onArchivePost={(post) => { void handleArchivePost(post); }}
    onPublishPost={(post) => { void handlePublishPost(post); }}
    onUnpublishPost={(post) => { void handleUnpublishPost(post); }} />;
}
