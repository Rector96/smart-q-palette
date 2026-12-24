import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  BookOpen,
  Check,
  Clock3,
  Search,
  Share2,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import type { BlogCategory, BlogPostWithCategory } from "@/lib/blog-types";
import { getBlogCoverImageUrl } from "@/lib/blog-public";

function copyShareLink(value: string): Promise<void> {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(value);
  return new Promise((resolve, reject) => {
    const field = document.createElement("textarea");
    field.value = value;
    field.setAttribute("readonly", "");
    field.style.position = "fixed";
    field.style.opacity = "0";
    document.body.appendChild(field);
    field.select();
    const copied = document.execCommand("copy");
    field.remove();
    if (copied) resolve();
    else reject(new Error("Copy failed"));
  });
}

interface BlogHomePageProps {
  posts: BlogPostWithCategory[];
  categories: BlogCategory[];
  loading?: boolean;
  onSearch?: (query: string) => void;
  onCategorySelect?: (slug: string | null) => void;
}

function formatPublishedDate(value: string): string {
  return new Date(value).toLocaleDateString("en-NG", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function ArticleCard({
  post,
  featured = false,
}: {
  post: BlogPostWithCategory;
  featured?: boolean;
}) {
  return (
    <Link
      to={`/blog/${post.slug}`}
      className={`group relative flex h-full flex-col overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm transition duration-300 hover:-translate-y-1 hover:border-primary/30 hover:shadow-xl hover:shadow-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${
        featured ? "md:grid md:grid-cols-[1.05fr_0.95fr]" : ""
      }`}
    >
      <div
        className={`relative isolate overflow-hidden bg-gradient-to-br from-primary/20 via-indigo-500/10 to-muted ${
          featured
            ? "min-h-56 sm:min-h-72 md:min-h-[330px]"
            : "aspect-[16/9] min-h-44"
        }`}
      >
        {post.cover_image_path ? (
          <img
            src={getBlogCoverImageUrl(post.cover_image_path)}
            alt={post.cover_image_alt || post.title}
            loading="lazy"
            className="absolute inset-0 h-full w-full object-cover transition duration-700 group-hover:scale-[1.04]"
          />
        ) : (
          <div
            aria-hidden="true"
            className="absolute inset-0 overflow-hidden bg-[radial-gradient(circle_at_75%_20%,hsl(var(--primary)/.2),transparent_38%),linear-gradient(135deg,transparent_40%,hsl(var(--accent)/.2))]"
          >
            <div className="absolute -left-12 -top-16 h-48 w-48 rounded-full bg-primary/15 blur-3xl" />
            <div className="absolute -bottom-20 -right-10 h-56 w-56 rounded-full bg-indigo-400/20 blur-3xl" />
            <div className="absolute inset-0 flex items-center justify-center">
              <span className="relative flex h-28 w-28 items-center justify-center rounded-[2rem] border border-white/60 bg-white/70 text-primary shadow-xl shadow-primary/10 backdrop-blur-md transition duration-500 group-hover:rotate-[-4deg] group-hover:scale-105 dark:border-white/10 dark:bg-slate-950/50">
                <BookOpen className="h-12 w-12 stroke-[1.5]" />
                <span className="absolute -right-8 -top-5 h-10 w-10 rounded-xl border border-white/60 bg-white/80 shadow-lg dark:border-white/10 dark:bg-slate-900/80" />
                <span className="absolute -bottom-5 -left-7 h-8 w-12 rounded-lg border border-white/60 bg-primary/10 shadow-md dark:border-white/10" />
              </span>
            </div>
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/65 via-slate-950/5 to-transparent" />
        <Badge className="absolute bottom-4 left-4 max-w-[calc(100%-2rem)] truncate rounded-full border border-white/20 bg-white/15 text-white shadow-sm backdrop-blur-md hover:bg-white/20">
          {post.category?.name || "Learning"}
        </Badge>
        <span className="absolute right-4 top-4 inline-flex items-center gap-1.5 rounded-full border border-white/30 bg-slate-950/45 px-3 py-1.5 text-xs font-medium text-white shadow-sm backdrop-blur-md">
          <Clock3 className="h-3.5 w-3.5" />
          {post.reading_time_minutes} min read
        </span>
      </div>

      <div
        className={`flex min-w-0 flex-1 flex-col ${
          featured ? "justify-center p-5 sm:p-7 lg:p-9" : "p-4 sm:p-5"
        }`}
      >
        <div className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <span className="font-medium text-foreground/80">{post.author_name}</span>
          {post.published_at && (
            <>
              <span aria-hidden="true">·</span>
              <time dateTime={post.published_at}>
                {formatPublishedDate(post.published_at)}
              </time>
            </>
          )}
        </div>
        <h2
          id={featured ? "featured-title" : undefined}
          className={`font-bold leading-tight tracking-tight transition-colors group-hover:text-primary ${
            featured
              ? "text-xl sm:text-2xl lg:text-3xl"
              : "text-base sm:text-lg"
          }`}
        >
          {post.title}
        </h2>
        <p
          className={`mt-3 text-sm leading-6 text-muted-foreground ${
            featured ? "sm:text-base sm:leading-7" : "line-clamp-3"
          }`}
        >
          {post.excerpt}
        </p>
        <span className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-primary">
          Read article
          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
        </span>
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
      const matchesCategory =
        !activeCategory || post.category?.slug === activeCategory;
      const matchesQuery =
        !normalized ||
        [post.title, post.excerpt, post.author_name, ...(post.tags || [])]
          .join(" ")
          .toLowerCase()
          .includes(normalized);
      return matchesCategory && matchesQuery;
    });
  }, [posts, query, activeCategory]);

  const featured = visiblePosts.find((post) => post.featured) || visiblePosts[0];
  const latest = visiblePosts.filter((post) => post.id !== featured?.id);

  const shareBlog = async () => {
    const url = window.location.origin + "/blog/";
    try {
      if (typeof navigator.share === "function") {
        await navigator.share({
          title: "ROCKCBT Learning Hub",
          text: "Explore JAMB, WAEC and NECO exam guides, study strategies and learning resources from ROCKCBT.",
          url,
        });
        return;
      }
      await copyShareLink(url);
      toast.success("Blog link copied. You can now share it anywhere.");
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
      toast.error("Could not share the Blog link. Please copy the page address.");
    }
  };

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
      <div className="mx-auto max-w-[1600px] px-4 pb-12 sm:px-6 lg:px-8">
        <section
          id="topics"
          className="border-b border-border/70 py-5 sm:py-7"
        >
          <div className="flex flex-col gap-4 sm:gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Sparkles className="h-3.5 w-3.5" />
                </span>
                <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-primary">
                  ROCKCBT Learning Hub
                </p>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
                  Find what you need
                </h1>
                <span className="inline-flex items-center rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">
                  {visiblePosts.length}{" "}
                  {visiblePosts.length === 1 ? "article" : "articles"}
                </span>
              </div>
              <p className="mt-1.5 max-w-2xl text-sm leading-5 text-muted-foreground">
                Practical guides for your JAMB, WAEC and NECO preparation.
              </p>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row lg:items-center">
              <Button type="button" variant="outline" className="h-11 shrink-0 rounded-xl" onClick={shareBlog}>
                <Share2 className="mr-2 h-4 w-4" />
                Share Blog
              </Button>
              <div className="relative w-full lg:max-w-sm">
              <Search
                aria-hidden="true"
                className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                value={query}
                onChange={(event) => changeSearch(event.target.value)}
                placeholder="Search articles and study guides"
                className="h-11 rounded-xl border-border/80 bg-card pl-10 shadow-sm transition-shadow focus-visible:shadow-md"
                aria-label="Search articles"
              />
              </div>
            </div>
          </div>

          <div className="mt-5 rounded-2xl border border-border/70 bg-card/70 p-3 sm:mt-6 sm:p-4">
            <div className="mb-2.5 flex items-center justify-between gap-3 px-1">
              <div className="flex items-center gap-2">
                <p className="text-xs font-semibold text-foreground">
                  Browse topics
                </p>
                <span className="h-1 w-1 rounded-full bg-border" />
                <span className="text-xs text-muted-foreground">
                  {categories.filter((category) => category.is_active).length}{" "}
                  categories
                </span>
              </div>
              {activeCategory && (
                <button
                  type="button"
                  onClick={() => changeCategory(null)}
                  className="shrink-0 text-xs font-medium text-primary transition-colors hover:text-primary/80"
                >
                  Clear filter
                </button>
              )}
            </div>

            <div
              className="-mx-3 flex gap-2 overflow-x-auto overscroll-x-contain px-3 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0"
              aria-label="Filter articles by topic"
            >
              <Button
                size="sm"
                variant={!activeCategory ? "default" : "outline"}
                className={`h-9 shrink-0 rounded-xl px-3.5 ${
                  activeCategory
                    ? "bg-background hover:bg-muted"
                    : "shadow-sm shadow-primary/15"
                }`}
                aria-pressed={!activeCategory}
                onClick={() => changeCategory(null)}
              >
                {!activeCategory && <Check className="mr-1.5 h-3.5 w-3.5" />}
                All topics
              </Button>
              {categories
                .filter((category) => category.is_active)
                .map((category) => {
                  const isActive = activeCategory === category.slug;
                  return (
                    <Button
                      key={category.id}
                      size="sm"
                      variant={isActive ? "default" : "outline"}
                      className={`h-9 shrink-0 rounded-xl px-3.5 ${
                        isActive
                          ? "shadow-sm shadow-primary/15"
                          : "bg-background hover:bg-muted"
                      }`}
                      aria-pressed={isActive}
                      onClick={() => changeCategory(category.slug)}
                    >
                      {isActive && (
                        <Check className="mr-1.5 h-3.5 w-3.5" />
                      )}
                      {category.name}
                    </Button>
                  );
                })}
            </div>
          </div>
        </section>

        {loading ? (
          <section
            aria-label="Loading articles"
            className="space-y-8 py-8 sm:py-10"
          >
            <div className="h-72 animate-pulse rounded-2xl bg-muted sm:h-80" />
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {[1, 2, 3, 4].map((item) => (
                <div
                  key={item}
                  className="h-72 animate-pulse rounded-2xl bg-muted"
                />
              ))}
            </div>
          </section>
        ) : featured ? (
          <>
            <section className="py-7 sm:py-9" aria-labelledby="featured-title">
              <div className="mb-4 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-primary">
                <Sparkles className="h-4 w-4" />
                Featured guide
              </div>
              <ArticleCard post={featured} featured />
            </section>

            <section className="pb-10 sm:pb-14" aria-labelledby="latest-title">
              <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-primary">
                    Keep learning
                  </p>
                  <h2
                    id="latest-title"
                    className="mt-1 text-2xl font-bold tracking-tight"
                  >
                    Latest articles
                  </h2>
                </div>
                <span className="text-sm text-muted-foreground">
                  {latest.length}{" "}
                  {latest.length === 1 ? "more guide" : "more guides"}
                </span>
              </div>
              {latest.length ? (
                <div className="grid auto-rows-fr gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  {latest.map((post) => (
                    <ArticleCard key={post.id} post={post} />
                  ))}
                </div>
              ) : (
                <p className="rounded-2xl border border-dashed p-8 text-center text-sm text-muted-foreground">
                  No more articles in this topic yet.
                </p>
              )}
            </section>
          </>
        ) : (
          <div className="my-10 rounded-3xl border border-dashed bg-card px-6 py-16 text-center sm:my-14">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <BookOpen className="h-6 w-6" />
            </span>
            <h2 className="mt-4 text-xl font-semibold">
              {query || activeCategory
                ? "No matching articles"
                : "The Learning Hub is getting ready"}
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted-foreground">
              {query || activeCategory
                ? "Try another search or choose a different topic."
                : "New, carefully reviewed exam guides and learning resources will appear here."}
            </p>
            {(query || activeCategory) && (
              <Button
                variant="outline"
                className="mt-5 rounded-xl"
                onClick={() => {
                  changeSearch("");
                  changeCategory(null);
                }}
              >
                Clear filters
              </Button>
            )}
          </div>
        )}

        <section className="relative isolate overflow-hidden rounded-3xl bg-slate-950 px-5 py-8 text-white shadow-xl shadow-primary/10 sm:px-8 sm:py-10 lg:px-10">
          <div
            aria-hidden="true"
            className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top_right,rgba(99,102,241,0.42),transparent_48%),radial-gradient(ellipse_at_bottom_left,rgba(14,165,233,0.2),transparent_45%)]"
          />
          <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="max-w-2xl">
              <Badge className="border-white/15 bg-white/10 text-white hover:bg-white/10">
                Put knowledge into practice
              </Badge>
              <h2 className="mt-3 text-2xl font-bold tracking-tight sm:text-3xl">
                Ready to test what you know?
              </h2>
              <p className="mt-2 text-sm leading-6 text-white/70 sm:text-base">
                Practise exam-style questions and learn from your results on
                ROCKCBT.
              </p>
            </div>
            <Button
              asChild
              size="lg"
              className="shrink-0 rounded-xl bg-white text-slate-950 hover:bg-white/90"
            >
              <Link to="/select-subjects?mode=practice">
                Explore free practice
                <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
            </Button>
          </div>
        </section>
      </div>
    </main>
  );
}
