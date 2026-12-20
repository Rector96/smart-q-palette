import { useEffect, useId, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import ReactMarkdown from "react-markdown";
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookOpen,
  Check,
  Clock3,
  List,
  Minus,
  Moon,
  Plus,
  Share2,
  Sun,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import type { BlogPostWithCategory } from "@/lib/blog-types";
import {
  extractTableOfContents,
  formatPlainTextArticleMarkdown,
  slugifyHeading,
} from "@/lib/blog-utils";
import {
  addBlogHeadingIds,
  extractBlogArticleTableOfContents,
  hasBlogPostContent,
  sanitizeBlogRichContent,
} from "@/lib/blog-rich-content";
import { getBlogCoverImageUrl } from "@/lib/blog-public";
import {
  getBlogImageLayoutStyle,
  parseBlogImageMetadata,
} from "@/lib/blog-image-metadata";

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

interface BlogArticlePageProps {
  post: BlogPostWithCategory;
  bookmarked?: boolean;
  onBookmark?: () => void;
}

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString("en-NG", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export default function BlogArticlePage({
  post,
  bookmarked = false,
  onBookmark,
}: BlogArticlePageProps) {
  const sanitizedHtml = useMemo(
    () => post.content_html ? sanitizeBlogRichContent(post.content_html) : "",
    [post.content_html],
  );
  const hasSanitizedHtmlContent = useMemo(
    () => Boolean(sanitizedHtml && hasBlogPostContent("", sanitizedHtml)),
    [sanitizedHtml],
  );
  const formattedContent = useMemo(
    () => formatPlainTextArticleMarkdown(post.content_markdown),
    [post.content_markdown],
  );
  const toc = useMemo(
    () => hasSanitizedHtmlContent
      ? extractBlogArticleTableOfContents(post.content_markdown, sanitizedHtml)
      : extractTableOfContents(formattedContent),
    [formattedContent, hasSanitizedHtmlContent, post.content_markdown, sanitizedHtml],
  );
  const [fontSize, setFontSize] = useState(18);
  const [readerDark, setReaderDark] = useState(false);
  const [showContents, setShowContents] = useState(false);
  const [progress, setProgress] = useState(0);
  const [copied, setCopied] = useState(false);
  const tocId = useId();

  useEffect(() => {
    const updateProgress = () => {
      const scrollable = document.documentElement.scrollHeight - window.innerHeight;
      setProgress(
        scrollable > 0
          ? Math.min(100, Math.max(0, (window.scrollY / scrollable) * 100))
          : 0,
      );
    };

    updateProgress();
    window.addEventListener("scroll", updateProgress, { passive: true });
    window.addEventListener("resize", updateProgress);
    return () => {
      window.removeEventListener("scroll", updateProgress);
      window.removeEventListener("resize", updateProgress);
    };
  }, []);

  const shareArticle = async () => {
    const url = window.location.origin + "/blog/" + encodeURIComponent(post.slug) + "/";
    try {
      if (typeof navigator.share === "function") {
        await navigator.share({ title: post.title, text: post.excerpt, url });
        return;
      }
      await copyShareLink(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
      toast.success("Article link copied. Its cover preview will appear when shared.");
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
      toast.error("Could not share this article. Please copy the page address.");
    }
  };

  const headingIds = useMemo(() => toc.map((item) => item.id), [toc]);
  let headingIndex = 0;
  const publishedDate = post.published_at ? formatDate(post.published_at) : null;
  const authorInitial = post.author_name.trim().charAt(0).toUpperCase() || "R";

  const renderContents = (className: string) => (
    <nav aria-label="Table of contents" className={className}>
      <p className="mb-3 text-[11px] font-bold uppercase tracking-[0.18em] text-muted-foreground">
        On this page
      </p>
      {toc.length ? (
        <ul className="space-y-2.5 border-l border-border pl-3">
          {toc.map((item) => (
            <li
              key={item.id}
              className={item.level === 3 ? "pl-3" : ""}
            >
              <a
                href={`#${item.id}`}
                onClick={() => setShowContents(false)}
                className="block text-sm leading-5 text-muted-foreground transition-colors hover:text-primary focus-visible:text-primary"
              >
                {item.text}
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">
          Contents will appear here.
        </p>
      )}
    </nav>
  );

  return (
    <main className="min-h-screen bg-background pb-24 lg:pb-0">
      <div
        role="progressbar"
        aria-label="Reading progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(progress)}
        className="fixed left-0 right-0 top-0 z-[60] h-1 bg-muted"
      >
        <div
          className="h-full bg-primary transition-[width] duration-100"
          style={{ width: `${progress}%` }}
        />
      </div>

      <header className="sticky top-0 z-50 border-b border-border/80 bg-background/90 shadow-sm shadow-slate-950/[0.03] backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-[1600px] items-center gap-2 px-3 sm:h-16 sm:px-5 lg:px-8">
          <Link
            to="/blog"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-1.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            aria-label="Back to Learning Hub"
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="hidden sm:inline">Back</span>
          </Link>

          <div className="min-w-0 flex-1 lg:hidden">
            <p className="truncate text-xs font-semibold text-foreground">
              {post.title}
            </p>
          </div>

          <div className="hidden min-w-0 flex-1 items-center justify-center gap-2 text-sm lg:flex">
            <Link
              to="/blog"
              className="shrink-0 text-muted-foreground transition-colors hover:text-primary"
            >
              Learning Hub
            </Link>
            <span className="text-muted-foreground/50">/</span>
            <span className="truncate font-medium text-foreground">
              {post.title}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 rounded-lg sm:h-9 sm:w-9"
              onClick={() => setReaderDark((value) => !value)}
              aria-pressed={readerDark}
              aria-label={
                readerDark
                  ? "Switch to light reader mode"
                  : "Switch to dark reader mode"
              }
              title={readerDark ? "Light reader mode" : "Dark reader mode"}
            >
              {readerDark ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </Button>
            <span className="mx-0.5 hidden h-5 w-px bg-border sm:block" />
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 rounded-lg sm:h-9 sm:w-9"
              onClick={() => setFontSize((size) => Math.max(15, size - 1))}
              aria-label="Decrease text size"
              title="Decrease text size"
            >
              <span className="text-xs font-semibold">A−</span>
            </Button>
            <span className="hidden min-w-9 text-center text-xs tabular-nums text-muted-foreground sm:inline">
              {fontSize}px
            </span>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 rounded-lg sm:h-9 sm:w-9"
              onClick={() => setFontSize((size) => Math.min(23, size + 1))}
              aria-label="Increase text size"
              title="Increase text size"
            >
              <span className="text-xs font-semibold">A+</span>
            </Button>
            {onBookmark && (
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 rounded-lg sm:h-9 sm:w-9"
                onClick={onBookmark}
                aria-label={bookmarked ? "Remove bookmark" : "Bookmark article"}
                title={bookmarked ? "Remove bookmark" : "Save article"}
              >
                <Bookmark
                  className={`h-4 w-4 ${
                    bookmarked ? "fill-current text-primary" : ""
                  }`}
                />
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 rounded-lg sm:h-9 sm:w-9"
              onClick={shareArticle}
              aria-label="Share article"
              title="Share article"
            >
              {copied ? (
                <Check className="h-4 w-4 text-primary" />
              ) : (
                <Share2 className="h-4 w-4" />
              )}
            </Button>
          </div>
        </div>
      </header>

      <div className="sticky top-14 z-40 border-b border-border/70 bg-background/95 px-3 py-2 backdrop-blur sm:top-16 sm:px-5 lg:hidden">
        <Button
          variant="outline"
          size="sm"
          className="w-full justify-between rounded-xl bg-card"
          onClick={() => setShowContents((value) => !value)}
          aria-expanded={showContents}
          aria-controls={tocId}
        >
          <span className="inline-flex items-center gap-2">
            <List className="h-4 w-4" />
            On this page
          </span>
          <span className="text-xs text-muted-foreground">
            {showContents ? "Hide" : `${toc.length} sections`}
          </span>
        </Button>
        <div
          id={tocId}
          hidden={!showContents}
          className={`absolute left-3 right-3 top-full mt-2 max-h-[50vh] overflow-y-auto rounded-2xl border bg-card p-4 shadow-xl sm:left-5 sm:right-5 ${
            showContents ? "block" : "hidden"
          }`}
        >
            {renderContents("")}
        </div>
      </div>

      <div className="mx-auto max-w-[1440px] px-4 pb-12 pt-7 sm:px-6 sm:pb-16 sm:pt-10 lg:px-8 lg:pt-12">
        <header className="mx-auto max-w-4xl">
          <div className="mb-4 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <Link to="/blog" className="transition-colors hover:text-primary">
              Learning Hub
            </Link>
            <span aria-hidden="true">/</span>
            <span>Articles</span>
            {post.category && (
              <>
                <span aria-hidden="true">/</span>
                <span className="truncate">{post.category.name}</span>
              </>
            )}
          </div>

          {post.category && (
            <Badge
              variant="secondary"
              className="rounded-full border border-primary/10 px-3 py-1 font-semibold text-primary"
            >
              {post.category.name}
            </Badge>
          )}
          <h1 className="mt-4 max-w-4xl break-words text-3xl font-bold leading-[1.12] tracking-tight sm:text-4xl lg:text-5xl">
            {post.title}
          </h1>
          <p className="mt-4 max-w-3xl text-base leading-7 text-muted-foreground sm:text-lg sm:leading-8">
            {post.excerpt}
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3 border-y border-border/70 py-4">
            <span className="inline-flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/10 text-sm font-bold text-primary">
                {authorInitial}
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-foreground">
                  {post.author_name}
                </span>
                {post.reviewer_name && (
                  <span className="block text-xs text-muted-foreground">
                    Reviewed by {post.reviewer_name}
                    {post.reviewed_at
                      ? ` · ${formatDate(post.reviewed_at)}`
                      : ""}
                  </span>
                )}
              </span>
            </span>
            {publishedDate && (
              <time
                dateTime={post.published_at ?? undefined}
                className="text-sm text-muted-foreground"
              >
                {publishedDate}
              </time>
            )}
            <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
              <Clock3 className="h-4 w-4" />
              {post.reading_time_minutes} min read
            </span>
          </div>
        </header>

        <div className="mx-auto mt-8 grid max-w-[1280px] gap-7 lg:mt-10 lg:grid-cols-[190px_minmax(0,760px)] lg:items-start lg:gap-8 2xl:grid-cols-[190px_minmax(0,760px)_220px] 2xl:gap-10">
          <aside className="hidden lg:block">
            <div className="sticky top-24">
              {renderContents("rounded-2xl border border-border/70 bg-card/70 p-4")}
            </div>
          </aside>

          <article className="min-w-0">
            <div
              className={
                readerDark
                  ? "dark overflow-hidden rounded-2xl border border-slate-800 bg-slate-950 px-4 py-6 text-slate-100 shadow-xl sm:px-8 sm:py-9"
                  : "overflow-hidden rounded-2xl border border-border/70 bg-card px-4 py-6 shadow-sm sm:px-8 sm:py-9"
              }
            >
              {post.cover_image_path && (
                <div className={`my-7 flex w-full ${(post.cover_image_alignment ?? "center") === "left" ? "justify-start" : (post.cover_image_alignment ?? "center") === "right" ? "justify-end" : "justify-center"}`}>
                  <figure style={{ width: `${post.cover_image_width ?? 100}%`, maxWidth: "100%" }}>
                    <img src={getBlogCoverImageUrl(post.cover_image_path)}
                      alt={post.cover_image_alt || post.title}
                      className="max-h-[560px] w-full rounded-xl object-contain" />
                    {post.cover_image_caption && (
                      <figcaption className="mt-2 text-center text-sm text-muted-foreground">
                        {post.cover_image_caption}
                      </figcaption>
                    )}
                  </figure>
                </div>
              )}
              <div
                className="prose prose-slate max-w-none break-words whitespace-pre-line leading-relaxed dark:prose-invert prose-headings:scroll-mt-24 prose-headings:break-words prose-p:my-5 prose-p:leading-[1.85] prose-li:my-2 prose-a:text-primary prose-img:rounded-xl prose-table:text-sm [&_table]:block [&_table]:w-full [&_table]:overflow-x-auto"
                style={{
                  fontSize: `${fontSize}px`,
                  overflowWrap: "anywhere",
                }}
              >
                {hasSanitizedHtmlContent ? (
                  <div
                    dangerouslySetInnerHTML={{
                      __html: addBlogHeadingIds(sanitizedHtml, toc),
                    }}
                  />
                ) : <ReactMarkdown
                  components={{
                    table: ({ children, ...props }) => (
                      <div className="my-6 w-full max-w-full overflow-x-auto rounded-lg border">
                        <table {...props} className="min-w-full">
                          {children}
                        </table>
                      </div>
                    ),
                    pre: ({ children, ...props }) => (
                      <pre
                        {...props}
                        className="my-5 max-w-full overflow-x-auto rounded-xl p-4 text-sm"
                      >
                        {children}
                      </pre>
                    ),
                    h2: ({ children, ...props }) => {
                      const id =
                        headingIds[headingIndex++] ||
                        slugifyHeading(String(children));
                      return (
                        <h2 id={id} {...props}>
                          {children}
                        </h2>
                      );
                    },
                    h1: ({ children, ...props }) => (
                    <h2 {...props}>
                     {children}
                     </h2>
                    ),
                    h3: ({ children, ...props }) => {
                      const id =
                        headingIds[headingIndex++] ||
                        slugifyHeading(String(children));
                      return (
                        <h3 id={id} {...props}>
                          {children}
                        </h3>
                      );
                    },
                    img: ({ src, alt, title, ...props }) => {
                      const settings = parseBlogImageMetadata(title);
                      const layout = getBlogImageLayoutStyle(settings);

                      return (
                        <figure className="my-6 max-w-full" style={layout}>
                          <img
                            {...props}
                            src={src}
                            alt={alt ?? ""}
                            title={settings.title || undefined}
                            loading="lazy"
                            decoding="async"
                            className="block h-auto w-full max-w-full rounded-xl"
                          />
                          {settings.caption && (
                            <figcaption className="mt-2 text-center text-sm text-muted-foreground">
                              {settings.caption}
                            </figcaption>
                          )}
                        </figure>
                      );
                    },
                  }}
                >
                  {formattedContent}
                </ReactMarkdown>}
              </div>
              </div>

            <section className="mt-8 rounded-2xl border border-primary/10 bg-gradient-to-br from-primary/[0.07] via-card to-indigo-500/[0.06] p-5 sm:p-7">
              <div className="flex items-start gap-4">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <BookOpen className="h-5 w-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold uppercase tracking-[0.16em] text-primary">
                    Keep your momentum
                  </p>
                  <h2 className="mt-1 text-xl font-bold tracking-tight sm:text-2xl">
                    Turn what you’ve learned into results.
                  </h2>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    Try exam-style questions and identify the topics to revise
                    next.
                  </p>
                  <Button asChild className="mt-4 rounded-xl">
                    <Link to="/select-subjects?mode=practice">
                      Start free practice
                      <ArrowRight className="ml-2 h-4 w-4" />
                    </Link>
                  </Button>
                </div>
              </div>
            </section>
          </article>

          <aside className="hidden 2xl:block">
            <div className="sticky top-24 space-y-4">
              <section className="rounded-2xl border border-primary/15 bg-gradient-to-br from-primary to-indigo-700 p-5 text-white shadow-lg shadow-primary/15">
                <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-white/70">
                  ROCKCBT
                </p>
                <h2 className="mt-2 text-lg font-bold leading-snug">
                  Prepare with purpose
                </h2>
                <p className="mt-2 text-sm leading-6 text-white/75">
                  Build confidence with focused practice and clear feedback.
                </p>
                <Button
                  asChild
                  variant="secondary"
                  className="mt-4 w-full rounded-xl"
                >
                  <Link to="/select-subjects?mode=practice">
                    Practise now
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Link>
                </Button>
              </section>

              <section className="rounded-2xl border border-border/70 bg-card p-5">
                <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
                  Reading guide
                </p>
                <p className="mt-3 flex items-center gap-2 text-sm font-medium">
                  <Clock3 className="h-4 w-4 text-primary" />
                  {post.reading_time_minutes} minutes
                </p>
                {publishedDate && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    Published {publishedDate}
                  </p>
                )}
              </section>
            </div>
          </aside>
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-50 border-t border-border/80 bg-background/95 p-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] shadow-[0_-8px_24px_rgba(15,23,42,0.08)] backdrop-blur-xl lg:hidden">
        <div className="mx-auto flex max-w-xl items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold">Ready to practise?</p>
            <p className="truncate text-[11px] text-muted-foreground">
              Try questions from what you’ve learned.
            </p>
          </div>
          <Button
            asChild
            size="sm"
            className="shrink-0 rounded-xl px-3"
          >
            <Link to="/select-subjects?mode=practice">
              Practise now
              <ArrowRight className="ml-1.5 h-4 w-4" />
            </Link>
          </Button>
        </div>
      </div>
    </main>
  );
}
