import { useEffect, useId, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import ReactMarkdown from "react-markdown";
import { ArrowLeft, Bookmark, BookOpen, Check, Clock3, List, Minus, Moon, Plus, Share2, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { BlogPostWithCategory } from "@/lib/blog-types";
import { extractTableOfContents, slugifyHeading } from "@/lib/blog-utils";
import { getBlogCoverImageUrl } from "@/lib/blog-public";
import { getBlogImageLayoutStyle, parseBlogImageMetadata } from "@/lib/blog-image-metadata";

interface BlogArticlePageProps {
  post: BlogPostWithCategory;
  bookmarked?: boolean;
  onBookmark?: () => void;
}

export default function BlogArticlePage({ post, bookmarked = false, onBookmark }: BlogArticlePageProps) {
  const toc = useMemo(() => extractTableOfContents(post.content_markdown), [post.content_markdown]);
  const [fontSize, setFontSize] = useState(18);
  const [readerDark, setReaderDark] = useState(false);
  const [showContents, setShowContents] = useState(false);
  const tocId = useId();
  const [progress, setProgress] = useState(0);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const updateProgress = () => {
      const scrollable = document.documentElement.scrollHeight - window.innerHeight;
      setProgress(scrollable > 0 ? Math.min(100, Math.max(0, (window.scrollY / scrollable) * 100)) : 0);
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
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title: post.title, text: post.excerpt, url });
      } else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
      }
    } catch {
      // A dismissed share sheet is not an error the reader needs to see.
    }
  };

  const headingIds = useMemo(() => toc.map((item) => item.id), [toc]);
  let headingIndex = 0;

  return (
    <main className="min-h-screen bg-background">
      <div role="progressbar" aria-label="Reading progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress)} className="fixed left-0 right-0 top-0 z-50 h-1 bg-muted"><div className="h-full bg-primary transition-[width] duration-100" style={{ width: `${progress}%` }} /></div>
      <div className="container mx-auto max-w-7xl px-3 pb-12 pt-5 sm:px-4 sm:pb-16 sm:pt-10">
        <Link to="/blog" className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground transition-colors hover:text-primary"><ArrowLeft className="h-4 w-4" /> Back to Learning Hub</Link>
        <header className="mx-auto mt-8 max-w-4xl">
          {post.category && <Badge variant="secondary" className="rounded-full">{post.category.name}</Badge>}
          <h1 className="mt-4 break-words text-3xl font-bold leading-tight tracking-tight sm:mt-5 sm:text-4xl lg:text-5xl">{post.title}</h1>
       <p className="mt-4 text-base leading-7 text-muted-foreground sm:mt-5 sm:text-xl sm:leading-8">{post.excerpt}</p>
          <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-3 border-y py-4 text-sm text-muted-foreground">
            <span className="font-semibold text-foreground">{post.author_name}</span>
            {post.reviewer_name && <span>Reviewed by {post.reviewer_name}{post.reviewed_at ? ` · ${new Date(post.reviewed_at).toLocaleDateString("en-NG", { day: "numeric", month: "long", year: "numeric" })}` : ""}</span>}
            {post.published_at && <time dateTime={post.published_at}>{new Date(post.published_at).toLocaleDateString("en-NG", { day: "numeric", month: "long", year: "numeric" })}</time>}
            <span className="inline-flex items-center gap-1"><Clock3 className="h-4 w-4" /> {post.reading_time_minutes} min read</span>
            <span className="ml-auto flex items-center gap-2">
              {onBookmark && <Button size="sm" variant="ghost" onClick={onBookmark} aria-label={bookmarked ? "Remove bookmark" : "Bookmark article"}><Bookmark className={`mr-1 h-4 w-4 ${bookmarked ? "fill-current text-primary" : ""}`} />{bookmarked ? "Saved" : "Save"}</Button>}
              <Button size="sm" variant="ghost" onClick={shareArticle} aria-label="Share article"><Share2 className="mr-1 h-4 w-4" />{copied ? <><Check className="h-4 w-4" /> Copied</> : "Share"}</Button>
            </span>
          </div>
        </header>
               {post.cover_image_path && (
          <div className="mx-auto mt-6 max-w-5xl overflow-hidden rounded-xl border sm:mt-8 sm:rounded-2xl">
            <img
              src={getBlogCoverImageUrl(post.cover_image_path)}
              alt={post.cover_image_alt || post.title}
              className="max-h-[520px] min-h-40 w-full object-cover sm:min-h-56"
            />
          </div>
        )}

        <div className="mx-auto mt-10 grid max-w-7xl gap-8 lg:grid-cols-[minmax(160px,200px)_minmax(0,760px)] lg:gap-10 lg:items-start 2xl:grid-cols-[200px_minmax(0,760px)_minmax(180px,1fr)]">
          <aside className="lg:sticky lg:top-8">
            <Button variant="outline" size="sm" className="w-full justify-between lg:hidden" onClick={() => setShowContents((value) => !value)} aria-expanded={showContents} aria-controls={tocId}><span className="inline-flex items-center gap-2"><List className="h-4 w-4" /> On this page</span><span>{showContents ? "Hide" : "Show"}</span></Button>
            <nav id={tocId} aria-label="Table of contents" className={`${showContents ? "mt-3 block" : "hidden"} rounded-xl border bg-card p-4 lg:mt-0 lg:block lg:border-0 lg:bg-transparent lg:p-0`}>
              <p className="mb-3 text-xs font-semibold uppercase tracking-[.16em] text-muted-foreground">On this page</p>
              {toc.length ? <ul className="space-y-2 border-l pl-3">{toc.map((item) => <li key={item.id} className={item.level === 3 ? "pl-3" : ""}><a href={`#${item.id}`} className="text-sm leading-5 text-muted-foreground transition-colors hover:text-primary">{item.text}</a></li>)}</ul> : <p className="text-sm text-muted-foreground">Contents will appear here.</p>}
            </nav>
          </aside>

          <article className="min-w-0">
            <div className="mb-5 flex items-center justify-between rounded-xl border bg-card px-3 py-2">
              <span className="text-xs font-medium text-muted-foreground">Reading settings</span>
              <div className="flex items-center gap-1">
                <Button variant="ghost" size="sm" className="h-8 gap-1.5 px-2 text-xs" onClick={() => setReaderDark((value) => !value)} aria-pressed={readerDark} aria-label={readerDark ? "Switch to light reader mode" : "Switch to dark reader mode"}>{readerDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}{readerDark ? "Light" : "Dark"}</Button>
                <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setFontSize((size) => Math.max(15, size - 1))} aria-label="Decrease text size"><Minus className="h-4 w-4" /></Button><span className="w-12 text-center text-xs tabular-nums">{fontSize}px</span><Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setFontSize((size) => Math.min(23, size + 1))} aria-label="Increase text size"><Plus className="h-4 w-4" /></Button>
              </div>
            </div>
            <div className={readerDark ? "dark rounded-2xl bg-slate-950 px-4 py-5 text-slate-100 sm:px-8 sm:py-8" : "rounded-2xl bg-transparent"}>
              <div
  className="prose prose-slate max-w-none break-words leading-relaxed dark:prose-invert prose-headings:scroll-mt-24 prose-headings:break-words prose-p:my-5 prose-p:leading-[1.85] prose-li:my-2 prose-a:text-primary prose-img:rounded-xl prose-table:text-sm"
  style={{ fontSize: `${fontSize}px`, overflowWrap: "anywhere" }}
>
             <ReactMarkdown components={{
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
    const id = headingIds[headingIndex++] || slugifyHeading(String(children));
    return <h2 id={id} {...props}>{children}</h2>;
  },
  h3: ({ children, ...props }) => {
    const id = headingIds[headingIndex++] || slugifyHeading(String(children));
    return <h3 id={id} {...props}>{children}</h3>;
  },
  img: ({ src, alt, title, ...props }) => {
    const settings = parseBlogImageMetadata(title);
    const layout = getBlogImageLayoutStyle(settings);

    return (
      <figure
        className="my-6 max-w-full"
        style={layout}
      >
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
}}>{post.content_markdown}</ReactMarkdown>
              </div>
            </div>
            <div className="mt-10 rounded-2xl border bg-muted/30 p-6 sm:p-8"><div className="flex items-center gap-2 text-primary"><BookOpen className="h-5 w-5" /><span className="text-xs font-semibold uppercase tracking-[.16em]">Keep practising</span></div><h2 className="mt-3 text-2xl font-bold">Turn what you’ve learned into results.</h2><p className="mt-2 text-sm leading-6 text-muted-foreground">Try exam-style questions and identify the topics to revise next.</p><Button asChild className="mt-5 rounded-xl"><Link to="/select-subjects?mode=practice">Start free practice</Link></Button></div>
          </article>

          <aside className="hidden 2xl:block"><div className="sticky top-8 rounded-2xl border bg-card p-5"><p className="text-xs font-semibold uppercase tracking-[.16em] text-primary">ROCKCBT</p><h2 className="mt-2 text-lg font-bold">Prepare with purpose</h2><p className="mt-2 text-sm leading-6 text-muted-foreground">Build confidence with focused practice and clear feedback.</p><Button asChild variant="outline" className="mt-4 w-full"><Link to="/select-subjects?mode=practice">Practise now</Link></Button></div></aside>
        </div>
      </div>
    </main>
  );
}
