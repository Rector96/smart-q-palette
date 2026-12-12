import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Archive, BookOpen, FolderPlus, LayoutDashboard, Pencil, Plus, Search, Send, Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import type { BlogCategory, BlogPostWithCategory, BlogPostStatus } from "@/lib/blog-types";
import type { BlogPostViewCount } from "@/lib/blog-analytics";

interface AdminBlogManagementProps {
  posts: BlogPostWithCategory[];
  categories: BlogCategory[];
  viewCounts?: BlogPostViewCount[];
  loading?: boolean;
  onCreateCategory?: (name: string) => void;
  onToggleCategory?: (category: BlogCategory) => void;
  onArchivePost?: (post: BlogPostWithCategory) => void;
  onPublishPost?: (post: BlogPostWithCategory) => void;
  onUnpublishPost?: (post: BlogPostWithCategory) => void;
}

type Filter = "all" | BlogPostStatus;

const statusLabel: Record<BlogPostStatus, string> = {
  draft: "Draft",
  published: "Published",
  archived: "Archived",
};

export default function AdminBlogManagement({
  posts,
  categories,
  viewCounts = [],
  loading = false,
  onCreateCategory,
  onToggleCategory,
  onArchivePost,
  onPublishPost,
  onUnpublishPost,
}: AdminBlogManagementProps) {
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [showCategories, setShowCategories] = useState(false);
  const [newCategory, setNewCategory] = useState("");

  const filteredPosts = useMemo(() => {
    const search = query.trim().toLowerCase();
    return posts.filter((post) => {
      const statusMatches = filter === "all" || post.status === filter;
      const searchMatches = !search || [post.title, post.slug, post.author_name, post.category?.name || ""].join(" ").toLowerCase().includes(search);
      return statusMatches && searchMatches;
    });
  }, [posts, filter, query]);

  const counts = useMemo(() => ({
    all: posts.length,
    draft: posts.filter((post) => post.status === "draft").length,
    published: posts.filter((post) => post.status === "published").length,
    archived: posts.filter((post) => post.status === "archived").length,
  }), [posts]);

  const viewCountByPostId = useMemo(() => new Map(viewCounts.map((item) => [item.post_id, item])), [viewCounts]);
  const totalViews = viewCounts.reduce((sum, item) => sum + item.views_total, 0);
  const viewsLast7Days = viewCounts.reduce((sum, item) => sum + item.views_7d, 0);
  const viewsLast30Days = viewCounts.reduce((sum, item) => sum + item.views_30d, 0);

  const createCategory = () => {
    const name = newCategory.trim();
    if (!name || !onCreateCategory) return;
    onCreateCategory(name);
    setNewCategory("");
  };

  return (
    <main className="min-h-screen bg-background">
      <div className="container mx-auto max-w-7xl space-y-7 px-4 py-8 sm:py-10">
        <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[.18em] text-primary">ROCKCBT Learning Hub</p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight">Blog management</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">Manage drafts, publish reviewed articles and organise the topics students can explore.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline"><Link to="/admin"><LayoutDashboard className="mr-2 h-4 w-4" /> Admin workspace</Link></Button>
            <Button variant="outline" onClick={() => setShowCategories((value) => !value)}><Settings2 className="mr-2 h-4 w-4" /> Categories</Button>
            <Button asChild><Link to="/admin/blog/new"><Plus className="mr-2 h-4 w-4" /> New article</Link></Button>
          </div>
        </header>

        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {(["all", "draft", "published", "archived"] as const).map((key) => (
            <button key={key} type="button" onClick={() => setFilter(key)} className={`rounded-xl border bg-card p-4 text-left transition-colors hover:border-primary/50 ${filter === key ? "border-primary ring-1 ring-primary/20" : ""}`}>
              <p className="text-sm capitalize text-muted-foreground">{key === "all" ? "All articles" : statusLabel[key]}</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">{counts[key]}</p>
            </button>
          ))}
        </section>

        <section className="grid gap-3 sm:grid-cols-3">
          <Card><CardContent className="p-4"><p className="text-sm text-muted-foreground">Article views · all time</p><p className="mt-1 text-2xl font-bold tabular-nums">{totalViews.toLocaleString()}</p></CardContent></Card>
          <Card><CardContent className="p-4"><p className="text-sm text-muted-foreground">Last 7 days</p><p className="mt-1 text-2xl font-bold tabular-nums">{viewsLast7Days.toLocaleString()}</p></CardContent></Card>
          <Card><CardContent className="p-4"><p className="text-sm text-muted-foreground">Last 30 days</p><p className="mt-1 text-2xl font-bold tabular-nums">{viewsLast30Days.toLocaleString()}</p></CardContent></Card>
        </section>

        {showCategories && (
          <Card>
            <CardContent className="space-y-4 p-4 sm:p-6">
              <div className="flex items-center gap-2"><FolderPlus className="h-5 w-5 text-primary" /><h2 className="font-semibold">Article categories</h2></div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input value={newCategory} onChange={(event) => setNewCategory(event.target.value)} placeholder="New category name" maxLength={80} />
                <Button onClick={createCategory} disabled={!newCategory.trim() || !onCreateCategory}>Add category</Button>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {categories.map((category) => (
                  <div key={category.id} className="flex items-center justify-between gap-3 rounded-lg border p-3">
                    <div className="min-w-0"><p className="truncate text-sm font-medium">{category.name}</p><p className="text-xs text-muted-foreground">/blog/category/{category.slug}</p></div>
                    <Button size="sm" variant="outline" disabled={!onToggleCategory} onClick={() => onToggleCategory?.(category)}>{category.is_active ? "Active" : "Inactive"}</Button>
                  </div>
                ))}
                {!categories.length && <p className="text-sm text-muted-foreground">No categories have been loaded.</p>}
              </div>
            </CardContent>
          </Card>
        )}

        <section className="space-y-4">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div><h2 className="text-xl font-bold">Articles</h2><p className="text-sm text-muted-foreground">Select an article to continue editing.</p></div>
            <div className="relative w-full sm:max-w-xs"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search articles" className="pl-9" /></div>
          </div>

          {loading ? (
            <div className="space-y-3">{[1, 2, 3].map((item) => <div key={item} className="h-24 animate-pulse rounded-xl bg-muted" />)}</div>
          ) : filteredPosts.length ? (
            <div className="space-y-3">
              {filteredPosts.map((post) => (
                <Card key={post.id}>
                  <CardContent className="flex flex-col justify-between gap-4 p-4 sm:flex-row sm:items-center sm:p-5">
                    <div className="min-w-0">
                      <div className="mb-2 flex flex-wrap items-center gap-2">
                        <Badge variant={post.status === "published" ? "default" : "secondary"}>{statusLabel[post.status]}</Badge>
                        {post.featured && <Badge variant="outline">Featured</Badge>}
                        <span className="text-xs text-muted-foreground">{post.category?.name || "Uncategorised"}</span>
                      </div>
                      <h3 className="truncate font-semibold">{post.title}</h3>
                      <p className="mt-1 text-xs text-muted-foreground">/{post.slug} · {post.reading_time_minutes} min read · {post.author_name}</p>
                      <p className="mt-2 text-xs text-muted-foreground">Views: <span className="font-semibold text-foreground">{(viewCountByPostId.get(post.id)?.views_total ?? 0).toLocaleString()}</span> total · {(viewCountByPostId.get(post.id)?.views_7d ?? 0).toLocaleString()} in 7d · {(viewCountByPostId.get(post.id)?.views_30d ?? 0).toLocaleString()} in 30d</p>
                    </div>
                    <div className="flex shrink-0 flex-wrap gap-2">
                      {post.status === "published" && <Button asChild size="sm" variant="outline"><Link to={`/blog/${post.slug}`}><BookOpen className="mr-1.5 h-4 w-4" /> View</Link></Button>}
                      {post.status === "draft" && <Button size="sm" onClick={() => onPublishPost?.(post)} disabled={!onPublishPost}><Send className="mr-1.5 h-4 w-4" /> Publish</Button>}
                      {post.status === "published" && <Button size="sm" variant="outline" onClick={() => onUnpublishPost?.(post)} disabled={!onUnpublishPost}>Unpublish</Button>}
                      <Button asChild size="sm" variant="outline"><Link to={`/admin/blog/${post.id}/edit`}><Pencil className="mr-1.5 h-4 w-4" /> Edit</Link></Button>
                      {post.status !== "archived" && <Button size="sm" variant="ghost" disabled={!onArchivePost} onClick={() => onArchivePost?.(post)}><Archive className="mr-1.5 h-4 w-4" /> Archive</Button>}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed px-6 py-14 text-center">
              <BookOpen className="mx-auto h-9 w-9 text-muted-foreground" />
              <h3 className="mt-4 font-semibold">{query || filter !== "all" ? "No matching articles" : "No articles loaded yet"}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{query || filter !== "all" ? "Try another search or status filter." : "Create the first draft when the blog data connection is ready."}</p>
              <Button asChild className="mt-5"><Link to="/admin/blog/new"><Plus className="mr-2 h-4 w-4" /> Create article</Link></Button>
            </div>
          )}
        </section>
        <p className="rounded-lg bg-muted/40 p-3 text-xs leading-5 text-muted-foreground">Only published articles appear in the public Learning Hub. Article views count one anonymous browser-tab session per article per day; repeat refreshes in that session do not add more views. No account identity or IP address is stored in these analytics records.</p>
      </div>
    </main>
  );
}
