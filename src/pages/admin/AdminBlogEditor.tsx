import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import BlogArticleEditor, { emptyBlogEditorDraft, type BlogEditorDraft } from "@/components/blog/BlogArticleEditor";
import { useAuth } from "@/contexts/AuthContext";
import { getBlogCoverImageUrl, loadAdminBlogData, loadBlogPostForAdmin, saveBlogDraft, uploadBlogCoverImage, uploadBlogInlineImage } from "@/lib/blog-admin";
import type { BlogCategory } from "@/lib/blog-types";

function draftStorageKey(userId: string, postId?: string) {
  return `rockcbt:blog-editor-draft:v1:${userId}:${postId || "new"}`;
}

export default function AdminBlogEditorPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [initialDraft, setInitialDraft] = useState<BlogEditorDraft>(emptyBlogEditorDraft);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [categories, setCategories] = useState<BlogCategory[]>([]);

  useEffect(() => {
    let active = true;
    if (!user?.id) return () => { active = false; };
    const storageKey = draftStorageKey(user.id, id);

    const restoreLocalDraft = (serverUpdatedAt?: string | null) => {
      try {
        const raw = localStorage.getItem(storageKey);
        if (!raw) return false;
        const saved = JSON.parse(raw) as { savedAt?: number; draft?: BlogEditorDraft };
        if (!saved.draft || typeof saved.savedAt !== "number") return false;
        const serverTime = serverUpdatedAt ? new Date(serverUpdatedAt).getTime() : 0;
        if (serverTime && serverTime >= saved.savedAt) return false;
        setInitialDraft({ ...emptyBlogEditorDraft, ...saved.draft });
        toast.info("Your unfinished article has been restored.");
        return true;
      } catch {
        return false;
      }
    };

    loadAdminBlogData().then((data) => { if (active) setCategories(data.categories); })
      .catch((error) => { if (active) toast.error(error instanceof Error ? error.message : "Could not load blog categories."); });

    if (!id) {
      restoreLocalDraft();
      setLoading(false);
      return () => { active = false; };
    }

    loadBlogPostForAdmin(id).then((post) => {
      if (!active) return;
      const serverDraft: BlogEditorDraft = {
        title: post.title, slug: post.slug, excerpt: post.excerpt,
        content_markdown: post.content_markdown, content_html: post.content_html ?? "", seo_title: post.seo_title ?? "",
        seo_description: post.seo_description ?? "", author_name: post.author_name,
        reviewer_name: post.reviewer_name ?? "",
        reviewed_at: post.reviewed_at ? new Date(post.reviewed_at).toISOString().slice(0, 10) : "",
        category_id: post.category_id ?? "", cover_image_path: post.cover_image_path ?? "",
        cover_image_alt: post.cover_image_alt ?? "",
        cover_image_width: ([25, 50, 75, 100] as const).find(
          (width) => width === post.cover_image_width,
        ) ?? 100,
        cover_image_alignment: post.cover_image_alignment ?? "center",
        cover_image_caption: post.cover_image_caption ?? "",
      };
      if (!restoreLocalDraft(post.updated_at)) setInitialDraft(serverDraft);
    }).catch((error) => toast.error(error instanceof Error ? error.message : "Could not load article."))
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id, user?.id]);

  const handleUploadCover = async (file: File): Promise<string> => {
    setUploading(true);
    try {
      const path = await uploadBlogCoverImage(file);
      toast.success("Cover image uploaded.");
      return path;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not upload cover image.");
      throw error;
    } finally { setUploading(false); }
  };
const handleUploadInlineImage = async (file: File): Promise<string> => {
  setUploading(true);
  try {
    const path = await uploadBlogInlineImage(file);
    toast.success("Article image uploaded.");
    return path;
  } catch (error) {
    toast.error(error instanceof Error ? error.message : "Could not upload article image.");
    throw error;
  } finally {
    setUploading(false);
  }
};

  const handleDraftChange = useCallback((draft: BlogEditorDraft) => {
    if (!user?.id) return;
    try {
      localStorage.setItem(draftStorageKey(user.id, id), JSON.stringify({ savedAt: Date.now(), draft }));
    } catch {
      // Continue editing if browser storage is unavailable or full.
    }
  }, [id, user?.id]);

  const handleSave = async (draft: BlogEditorDraft) => {
    if (!user) { toast.error("Your session has expired. Please sign in again."); return; }
    setSaving(true);
    try {
      await saveBlogDraft(draft, user.id, id);
      try { localStorage.removeItem(draftStorageKey(user.id, id)); } catch { /* Ignore unavailable browser storage. */ }
      toast.success("Draft saved.");
  navigate("/admin/blog", { replace: true });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save draft.");
    } finally { setSaving(false); }
  };

  return <main className="min-h-screen bg-background px-4 py-6 sm:py-8">
    <div className="mx-auto mb-5 max-w-7xl">
      <Button asChild variant="ghost" size="sm"><Link to="/admin/blog"><ArrowLeft className="mr-2 h-4 w-4" /> Back to blog management</Link></Button>
    </div>
    {loading ? <div className="mx-auto max-w-7xl animate-pulse rounded-xl bg-muted h-48" /> :
    <BlogArticleEditor key={id ?? "new"} initialDraft={initialDraft} categories={categories} onDraftChange={handleDraftChange} onUploadCover={handleUploadCover} onUploadImage={handleUploadInlineImage} getCoverUrl={getBlogCoverImageUrl} uploading={uploading} onSave={handleSave} saving={saving} />}
  </main>;
}