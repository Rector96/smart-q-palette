import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import BlogArticleEditor, { emptyBlogEditorDraft, type BlogEditorDraft } from "@/components/blog/BlogArticleEditor";
import { useAuth } from "@/contexts/AuthContext";
import { loadBlogPostForAdmin, saveBlogDraft } from "@/lib/blog-admin";

export default function AdminBlogEditorPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [initialDraft, setInitialDraft] = useState<BlogEditorDraft>(emptyBlogEditorDraft);
  const [loading, setLoading] = useState(Boolean(id));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    if (!id) return;
    loadBlogPostForAdmin(id).then((post) => {
      if (!active) return;
      setInitialDraft({
        title: post.title, slug: post.slug, excerpt: post.excerpt,
        content_markdown: post.content_markdown, seo_title: post.seo_title ?? "",
        seo_description: post.seo_description ?? "", author_name: post.author_name,
      });
    }).catch((error) => toast.error(error instanceof Error ? error.message : "Could not load article."))
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id]);

  const handleSave = async (draft: BlogEditorDraft) => {
    if (!user) { toast.error("Your session has expired. Please sign in again."); return; }
    setSaving(true);
    try {
      const savedId = await saveBlogDraft(draft, user.id, id);
      toast.success("Draft saved.");
      if (!id) navigate(`/admin/blog/${savedId}/edit`, { replace: true });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save draft.");
    } finally { setSaving(false); }
  };

  return <main className="min-h-screen bg-background px-4 py-6 sm:py-8">
    <div className="mx-auto mb-5 max-w-7xl">
      <Button asChild variant="ghost" size="sm"><Link to="/admin/blog"><ArrowLeft className="mr-2 h-4 w-4" /> Back to blog management</Link></Button>
    </div>
    {loading ? <div className="mx-auto max-w-7xl animate-pulse rounded-xl bg-muted h-48" /> :
      <BlogArticleEditor key={id ?? "new"} initialDraft={initialDraft} onSave={handleSave} saving={saving} />}
  </main>;
}
