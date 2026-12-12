import { useEffect, useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import { BookOpen, Eye, FileText, ImagePlus, PencilLine, Search, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { BlogCategory } from "@/lib/blog-types";
import { estimateReadingTime, slugifyHeading } from "@/lib/blog-utils";

export interface BlogEditorDraft {
  title: string;
  slug: string;
  excerpt: string;
  content_markdown: string;
  seo_title: string;
  seo_description: string;
  author_name: string;
  reviewer_name: string;
  reviewed_at: string;
  category_id: string;
  cover_image_path: string;
  cover_image_alt: string;
}

export const emptyBlogEditorDraft: BlogEditorDraft = {
  title: "", slug: "", excerpt: "", content_markdown: "",
  seo_title: "", seo_description: "", author_name: "ROCKCBT Editorial Team",
  reviewer_name: "", reviewed_at: "",
  category_id: "", cover_image_path: "", cover_image_alt: "",
};

interface BlogArticleEditorProps {
  initialDraft?: Partial<BlogEditorDraft>;
  categories?: BlogCategory[];
  onDraftChange?: (draft: BlogEditorDraft) => void;
  onSave?: (draft: BlogEditorDraft) => void;
  onUploadCover?: (file: File) => Promise<string>;
  getCoverUrl?: (path: string) => string;
  saving?: boolean;
  uploading?: boolean;
}

type EditorView = "write" | "preview";

export default function BlogArticleEditor({
  initialDraft, categories = [], onDraftChange, onSave, onUploadCover,
  getCoverUrl, saving = false, uploading = false,
}: BlogArticleEditorProps) {
  const [draft, setDraft] = useState<BlogEditorDraft>({ ...emptyBlogEditorDraft, ...initialDraft });
  const [view, setView] = useState<EditorView>("write");

  useEffect(() => { onDraftChange?.(draft); }, [draft, onDraftChange]);

  const readingTime = useMemo(() => estimateReadingTime(draft.content_markdown), [draft.content_markdown]);
  const update = <K extends keyof BlogEditorDraft,>(key: K, value: BlogEditorDraft[K]) => {
    setDraft((current) => ({ ...current, [key]: value }));
  };
  const updateTitle = (value: string) => {
    setDraft((current) => ({ ...current, title: value, slug: current.slug || slugifyHeading(value) }));
  };
  const uploadCover = async (file?: File) => {
    if (!file || !onUploadCover) return;
    try {
      const path = await onUploadCover(file);
      update("cover_image_path", path);
      if (!draft.cover_image_alt.trim()) update("cover_image_alt", draft.title.trim() ? draft.title + " cover image" : "Article cover image");
    } catch {
      // The page-level upload handler displays the actionable error.
    }
  };
  const canSave = Boolean(draft.title.trim() && draft.slug.trim() && draft.content_markdown.trim());

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">ROCKCBT Learning Hub</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">Article editor</h1>
          <p className="mt-1 text-sm text-muted-foreground">Write useful lessons, organise the topic and preview before publishing.</p>
        </div>
        <div className="flex items-center gap-2 rounded-full border bg-card px-3 py-2 text-xs text-muted-foreground"><BookOpen className="h-4 w-4 text-primary" />{readingTime} min read</div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-4">
          <Card><CardContent className="space-y-4 p-4 sm:p-6">
            <div className="space-y-2"><Label htmlFor="blog-title">Article title</Label><Input id="blog-title" value={draft.title} onChange={(event) => updateTitle(event.target.value)} placeholder="e.g. How to Prepare for JAMB 2027" className="h-12 text-base font-semibold" maxLength={180} /></div>
            <div className="space-y-2"><Label htmlFor="blog-slug">Article URL slug</Label><Input id="blog-slug" value={draft.slug} onChange={(event) => update("slug", slugifyHeading(event.target.value))} placeholder="how-to-prepare-for-jamb" /><p className="text-xs text-muted-foreground">URL preview: rockcbt.com/blog/{draft.slug || "your-article-slug"}</p></div>
            <div className="space-y-2"><Label htmlFor="blog-category">Topic category</Label><select id="blog-category" value={draft.category_id} onChange={(event) => update("category_id", event.target.value)} className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"><option value="">Choose a category (optional)</option>{categories.filter((category) => category.is_active).map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></div>
            <div className="space-y-2"><Label htmlFor="blog-excerpt">Short introduction</Label><Textarea id="blog-excerpt" value={draft.excerpt} onChange={(event) => update("excerpt", event.target.value)} placeholder="Summarise what students will learn in this article." rows={3} maxLength={320} /><p className="text-right text-xs text-muted-foreground">{draft.excerpt.length}/320</p></div>
            <div className="space-y-2"><Label htmlFor="blog-author">Author / editorial team</Label><Input id="blog-author" value={draft.author_name} onChange={(event) => update("author_name", event.target.value)} maxLength={120} /></div>
            <div className="grid gap-3 sm:grid-cols-2"><div className="space-y-2"><Label htmlFor="blog-reviewer">Reviewed by (optional)</Label><Input id="blog-reviewer" value={draft.reviewer_name} onChange={(event) => update("reviewer_name", event.target.value)} placeholder="Reviewer name" maxLength={120} /></div><div className="space-y-2"><Label htmlFor="blog-reviewed-at">Review date</Label><Input id="blog-reviewed-at" type="date" value={draft.reviewed_at} onChange={(event) => update("reviewed_at", event.target.value)} /></div></div>
          </CardContent></Card>

          <Card><CardContent className="space-y-4 p-4 sm:p-6">
            <div className="flex items-center gap-2"><ImagePlus className="h-4 w-4 text-primary" /><h2 className="font-semibold">Cover image</h2></div>
            {draft.cover_image_path && getCoverUrl && <img src={getCoverUrl(draft.cover_image_path)} alt={draft.cover_image_alt || "Article cover preview"} className="max-h-64 w-full rounded-xl border object-cover" />}
            <div className="flex flex-wrap items-center gap-3">
              <Button type="button" variant="outline" disabled={!onUploadCover || uploading} onClick={() => document.getElementById("blog-cover-upload")?.click()}><Upload className="mr-2 h-4 w-4" />{uploading ? "Uploading…" : draft.cover_image_path ? "Replace image" : "Upload cover image"}</Button>
              <span className="text-xs text-muted-foreground">JPEG, PNG, WebP or AVIF · maximum 5 MB</span>
              <input id="blog-cover-upload" type="file" accept="image/jpeg,image/png,image/webp,image/avif" className="hidden" onChange={(event) => { void uploadCover(event.target.files?.[0]); event.target.value = ""; }} />
            </div>
            <div className="space-y-2"><Label htmlFor="blog-cover-alt">Image alternative text</Label><Input id="blog-cover-alt" value={draft.cover_image_alt} onChange={(event) => update("cover_image_alt", event.target.value)} placeholder="Describe the image for accessibility" maxLength={180} /></div>
          </CardContent></Card>

          <Card><CardContent className="p-3 sm:p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-semibold">Article content</h2><p className="text-xs text-muted-foreground">Markdown supported: headings, lists, links, quotes and code blocks.</p></div><div className="flex rounded-lg border bg-muted p-1"><Button type="button" size="sm" variant={view === "write" ? "secondary" : "ghost"} onClick={() => setView("write")}><PencilLine className="mr-1.5 h-4 w-4" />Write</Button><Button type="button" size="sm" variant={view === "preview" ? "secondary" : "ghost"} onClick={() => setView("preview")}><Eye className="mr-1.5 h-4 w-4" />Preview</Button></div></div>
            {view === "write" ? <Textarea id="blog-markdown" aria-label="Article Markdown content" value={draft.content_markdown} onChange={(event) => update("content_markdown", event.target.value)} placeholder={"## Introduction\n\nStart with a clear answer to the student's question.\n\n## What you need to know\n\n- Explain each step clearly\n- Use examples students can practise"} className="min-h-[560px] resize-y font-mono text-sm leading-6" /> : <article className="prose prose-slate max-w-none dark:prose-invert min-h-[560px] rounded-lg border bg-background px-4 py-6 sm:px-7">{draft.title && <h1>{draft.title}</h1>}{draft.excerpt && <p className="lead">{draft.excerpt}</p>}{draft.content_markdown.trim() ? <ReactMarkdown>{draft.content_markdown}</ReactMarkdown> : <p className="text-muted-foreground">Your article preview will appear here as you write.</p>}</article>}
            <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground"><span>{draft.content_markdown.trim() ? draft.content_markdown.trim().split(/\s+/).length : 0} words</span><span>Embedded HTML is not executed.</span></div>
          </CardContent></Card>
        </div>

        <aside className="space-y-4">
          <Card><CardContent className="space-y-3 p-4"><div className="flex items-center gap-2"><Search className="h-4 w-4 text-primary" /><h2 className="font-semibold">Search appearance</h2></div>
            <div className="space-y-1.5"><Label htmlFor="blog-seo-title">SEO title</Label><Input id="blog-seo-title" value={draft.seo_title} onChange={(event) => update("seo_title", event.target.value)} placeholder={draft.title || "Search result title"} maxLength={70} /><p className="text-right text-xs text-muted-foreground">{draft.seo_title.length}/70</p></div>
            <div className="space-y-1.5"><Label htmlFor="blog-seo-description">SEO description</Label><Textarea id="blog-seo-description" value={draft.seo_description} onChange={(event) => update("seo_description", event.target.value)} placeholder={draft.excerpt || "Describe the article for search results."} rows={4} maxLength={170} /><p className="text-right text-xs text-muted-foreground">{draft.seo_description.length}/170</p></div>
            <div className="rounded-lg border bg-muted/40 p-3"><p className="text-xs text-muted-foreground">Google preview</p><p className="mt-1 text-sm font-medium text-primary">{draft.seo_title || draft.title || "Your article title"}</p><p className="mt-1 text-xs text-muted-foreground">rockcbt.com/blog/{draft.slug || "your-article-slug"}</p><p className="mt-1 text-xs text-muted-foreground">{draft.seo_description || draft.excerpt || "Your article description will appear here."}</p></div>
          </CardContent></Card>
          <Card><CardContent className="space-y-3 p-4"><div className="flex items-center gap-2"><FileText className="h-4 w-4 text-primary" /><h2 className="font-semibold">Editorial checklist</h2></div><ul className="space-y-2 text-sm text-muted-foreground"><li>• Answer the student's main question early.</li><li>• Use clear H2 headings and practical examples.</li><li>• Verify exam dates, rules and official claims.</li><li>• Add a reviewer for time-sensitive guidance.</li><li>• Check the mobile preview before publishing.</li></ul></CardContent></Card>
          {onSave && <Button className="w-full" disabled={!canSave || saving || uploading} onClick={() => onSave(draft)}>{saving ? "Saving article…" : "Save draft"}</Button>}
        </aside>
      </div>
    </div>
  );
}
