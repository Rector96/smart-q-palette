import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, BookOpen, Search, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import type { BlogCategory, BlogPostWithCategory } from "@/lib/blog-types";
import { getBlogCoverImageUrl } from "@/lib/blog-public";

interface BlogHomePageProps {
  posts: BlogPostWithCategory[];
  categories: BlogCategory[];
  loading?: boolean;
  onSearch?: (query: string) => void;
  onCategorySelect?: (slug: string | null) => void;
}

function ArticleCard({ post, featured = false }: { post: BlogPostWithCategory; featured?: boolean }) {
  return (
    <Link to={`/blog/${post.slug}`} className={`group block overflow-hidden rounded-2xl border bg-card transition-all active:scale-[0.99] hover:-translate-y-1 hover:shadow-lg ${featured ? "md:grid md:grid-cols-[1.1fr_0.9fr]" : ""}`}>
      <div className={`relative flex min-h-52 items-end overflow-hidden bg-gradient-to-br from-primary/20 via-primary/5 to-muted p-4 sm:p-5 ${featured ? "sm:min-h-64 md:min-h-[340px] md:p-8" : "sm:min-h-56"}`}>
        {post.cover_image_path && <img src={getBlogCoverImageUrl(post.cover_image_path)} alt={post.cover_image_alt || post.title} loading="lazy" className="absolute inset-0 h-full w-full object-cover" />}
        <div className={`absolute inset-0 opacity-60 ${post.cover_image_path ? "bg-black/40" : ""}`} style={{ backgroundImage: "radial-gradient(circle at 75% 20%, hsl(var(--primary) / .22), transparent 38%), linear-gradient(135deg, transparent 40%, hsl(var(--accent) / .12))" }} />
        <div className={`relative inline-flex w-fit items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold uppercase tracking-[.16em] shadow-sm backdrop-blur ${post.cover_image_path ? "bg-black/55 text-white" : "bg-background/80 text-primary"}`}>
          <BookOpen className="h-4 w-4" /> {post.category?.name || "Learning"}
        </div>
        <span className="absolute right-5 top-5 rounded-full border border-white/50 bg-background/80 px-3 py-1 text-xs font-medium backdrop-blur">
          {post.reading_time_minutes} min read
        </span>
      </div>
     <div className={`flex flex-col ${featured ? "justify-center p-5 sm:p-6 md:p-9" : "p-4 sm:p-5"}`}>
        <div className="mb-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span>{post.author_name}</span>
          {post.published_at && <><span>·</span><time dateTime={post.published_at}>{new Date(post.published_at).toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" })}</time></>}
        </div>
        <h2 className={`font-bold leading-tight tracking-tight group-hover:text-primary ${featured ? "text-xl sm:text-2xl md:text-4xl" : "text-base sm:text-lg"}`}>{post.title}</h2>
        <p className={`mt-3 text-sm leading-6 text-muted-foreground ${featured ? "md:text-base" : "line-clamp-3"}`}>{post.excerpt}</p>
        <span className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-primary">Read article <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" /></span>
      </div>
    </Link>
  );
}

export default function BlogHomePage({
  posts,
  categories,
  loading = false,
  onSearch,
  onCategorySelect,
}: BlogHomePageProps) {
  const [query, setQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const visiblePosts = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return posts.filter((post) => {
      const matchesCategory = !activeCategory || post.category?.slug === activeCategory;
      const matchesQuery = !normalized || [post.title, post.excerpt, post.author_name, ...(post.tags || [])].join(" ").toLowerCase().includes(normalized);
      return matchesCategory && matchesQuery;
    });
  }, [posts, query, activeCategory]);
  const featured = visiblePosts.find((post) => post.featured) || visiblePosts[0];
  const latest = visiblePosts.filter((post) => post.id !== featured?.id);

  const changeCategory = (slug: string | null) => {
    setActiveCategory(slug);
    onCategorySelect?.(slug);
  };
  const changeSearch = (value: string) => {
    setQuery(value);
    onSearch?.(value);
  };

  return (
    <main className="min-h-screen bg-background">
      <section className="relative overflow-hidden border-b bg-gradient-to-br from-primary/[.09] via-background to-accent/[.08]">
        <div className="pointer-events-none absolute -right-24 -top-32 h-96 w-96 rounded-full bg-primary/10 blur-3xl" />
      <div className="container relative mx-auto max-w-7xl px-4 py-10 sm:py-16 lg:py-20">
          <div className="max-w-3xl">
            <Badge variant="secondary" className="mb-5 gap-1.5 rounded-full px-3 py-1"><Sparkles className="h-3.5 w-3.5" /> ROCKCBT Learning Hub</Badge>
           <h1 className="text-3xl font-bold leading-[1.12] tracking-tight sm:text-4xl md:text-5xl lg:text-6xl">
  Learn smarter.
  <br />
  <span className="text-primary">Prepare with confidence.</span>
</h1>
            <p className="mt-5 max-w-2xl text-base leading-7 text-muted-foreground sm:text-lg">Clear exam guides, subject lessons and practical study strategies to help you prepare for JAMB, WAEC and NECO.</p>
            <div className="mt-8 flex max-w-xl flex-col gap-3 sm:flex-row">
              <div className="relative flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input value={query} onChange={(event) => changeSearch(event.target.value)} placeholder="Search exam guides and study tips" className="h-12 rounded-xl bg-background pl-10" aria-label="Search articles" /></div>
              <Button asChild size="lg" className="h-12 rounded-xl"><Link to="/select-subjects?mode=practice">Start free practice <ArrowRight className="ml-2 h-4 w-4" /></Link></Button>
            </div>
          </div>
        </div>
      </section>

      <div className="container mx-auto max-w-7xl px-4 py-10 sm:py-14">
        <div id="topics" className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div><p className="text-xs font-semibold uppercase tracking-[.18em] text-primary">Explore by topic</p><h2 className="mt-1 text-2xl font-bold tracking-tight">Find what you need</h2></div>
          <span className="text-sm text-muted-foreground">{posts.length} {posts.length === 1 ? "article" : "articles"}</span>
        </div>
       <div className="-mx-4 mb-8 flex gap-2 overflow-x-auto overscroll-x-contain px-4 pb-3 sm:mx-0 sm:mb-10 sm:px-0">
          <Button size="sm" variant={!activeCategory ? "default" : "outline"} className="shrink-0 rounded-full" onClick={() => changeCategory(null)}>All topics</Button>
          {categories.filter((category) => category.is_active).map((category) => <Button key={category.id} size="sm" variant={activeCategory === category.slug ? "default" : "outline"} className="shrink-0 rounded-full" onClick={() => changeCategory(category.slug)}>{category.name}</Button>)}
        </div>

        {loading ? (
          <div className="grid gap-5 md:grid-cols-2"><div className="h-72 animate-pulse rounded-2xl bg-muted" /><div className="h-72 animate-pulse rounded-2xl bg-muted" /></div>
        ) : featured ? (
          <>
            <div className="mb-12"><div className="mb-4 flex items-center gap-2 text-xs font-semibold uppercase tracking-[.18em] text-primary"><Sparkles className="h-4 w-4" /> Featured lesson</div><ArticleCard post={featured} featured /></div>
            <div className="mb-6 flex items-end justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-[.18em] text-primary">Keep learning</p><h2 className="mt-1 text-2xl font-bold tracking-tight">Latest articles</h2></div></div>
            {latest.length ? <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{latest.map((post) => <ArticleCard key={post.id} post={post} />)}</div> : <p className="rounded-2xl border border-dashed p-8 text-center text-sm text-muted-foreground">No more articles in this topic yet.</p>}
          </>
        ) : (
          <div className="rounded-2xl border border-dashed px-6 py-16 text-center">
            <BookOpen className="mx-auto h-9 w-9 text-muted-foreground" />
            <h2 className="mt-4 text-xl font-semibold">{query || activeCategory ? "No matching articles" : "The Learning Hub is getting ready"}</h2>
            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted-foreground">{query || activeCategory ? "Try another search or choose a different topic." : "New, carefully reviewed exam guides and learning resources will appear here."}</p>
            {(query || activeCategory) && <Button variant="outline" className="mt-5" onClick={() => { changeSearch(""); changeCategory(null); }}>Clear filters</Button>}
          </div>
        )}
      </div>

      <section className="border-t bg-muted/30">
        <div className="container mx-auto flex max-w-7xl flex-col items-start justify-between gap-5 px-4 py-10 sm:flex-row sm:items-center">
          <div><p className="text-xs font-semibold uppercase tracking-[.18em] text-primary">Put knowledge into practice</p><h2 className="mt-1 text-2xl font-bold">Ready to test what you know?</h2><p className="mt-2 text-sm text-muted-foreground">Practise questions and learn from your results on ROCKCBT.</p></div>
          <Button asChild size="lg" className="rounded-xl"><Link to="/select-subjects?mode=practice">Explore free practice <ArrowRight className="ml-2 h-4 w-4" /></Link></Button>
        </div>
      </section>
    </main>
  );
}
