
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, BookOpen, GraduationCap, Home, Sparkles } from "lucide-react";
import Logo from "@/components/Logo";

export default function BlogShell({
  children,
  readerMode = false,
}: {
  children: ReactNode;
  readerMode?: boolean;
}) {
  return (
    <div className="min-h-screen overflow-x-clip bg-background lg:grid lg:grid-cols-[240px_minmax(0,1fr)]">
      <aside className="sticky top-0 z-40 hidden h-screen flex-col border-r border-border bg-card/95 px-5 py-7 backdrop-blur lg:flex">
        <Link to="/" className="flex items-center rounded-xl px-2 py-2" aria-label="ROCKCBT homepage">
          <Logo size="sm" showText />
        </Link>

        <div className="mt-2 px-2">
          <span className="text-[10px] font-semibold uppercase tracking-[.18em] text-primary">
            Learning Hub
          </span>
        </div>

        <p className="mb-3 mt-9 px-3 text-[10px] font-bold uppercase tracking-[.2em] text-muted-foreground">
          Explore
        </p>

        <nav aria-label="Learning Hub navigation" className="space-y-1">
          <Link
            to="/blog"
            className="flex items-center gap-3 rounded-xl bg-primary/10 px-3 py-3 text-sm font-semibold text-primary"
          >
            <BookOpen className="h-4 w-4" />
            Learning Hub
          </Link>
          <Link
            to="/blog#topics"
            className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <Sparkles className="h-4 w-4" />
            Browse topics
          </Link>
          <Link
            to="/"
            className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <Home className="h-4 w-4" />
            ROCKCBT home
          </Link>
        </nav>

        <div className="mt-auto rounded-2xl border border-border bg-muted/40 p-4">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-background text-primary">
            <GraduationCap className="h-5 w-5" />
          </span>
          <h2 className="mt-3 text-sm font-bold">Ready to practise?</h2>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            Turn each lesson into progress with exam-style questions.
          </p>
          <Link
            to="/select-subjects?mode=practice"
            className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-primary"
          >
            Start free practice <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <Link
          to="/auth"
          className="mt-5 px-3 text-xs font-medium text-muted-foreground hover:text-primary"
        >
          Sign in to ROCKCBT
        </Link>
      </aside>

      <div className="min-w-0 overflow-x-clip">
        {!readerMode && (
          <header className="safe-area-top sticky top-0 z-40 flex items-center justify-between gap-2 border-b border-border bg-background/95 px-3 py-2.5 backdrop-blur sm:px-4 lg:hidden">
            <Link to="/" className="min-w-0 shrink" aria-label="ROCKCBT homepage">
              <Logo size="sm" showText />
            </Link>

            <div className="flex shrink-0 items-center gap-2">
              <Link to="/" className="rounded-lg px-2.5 py-2 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground" aria-label="Back to ROCKCBT home">
                Back to ROCKCBT
              </Link>
              <Link
                to="/select-subjects?mode=practice"
                className="rounded-xl bg-primary px-3 py-2.5 text-xs font-semibold text-primary-foreground shadow-sm transition-opacity hover:opacity-90"
              >
                Free practice
              </Link>
            </div>
          </header>
        )}

        {children}

        <footer className="border-t border-border bg-card/50">
          <div className="mx-auto flex max-w-7xl flex-col gap-5 px-4 py-8 sm:flex-row sm:items-center sm:justify-between sm:py-10">
            <div>
              <Link to="/" className="inline-flex items-center">
                <Logo size="sm" showText />
              </Link>
              <p className="mt-2 max-w-sm text-xs leading-5 text-muted-foreground">
                Learn smarter and prepare with confidence for JAMB, WAEC and NECO.
              </p>
            </div>

            <nav aria-label="Footer navigation" className="flex flex-wrap gap-x-5 gap-y-3 text-xs font-medium text-muted-foreground">
              <Link to="/" className="hover:text-primary">Home</Link>
              <Link to="/blog" className="hover:text-primary">Learning Hub</Link>
              <Link to="/select-subjects?mode=practice" className="hover:text-primary">Free practice</Link>
              <Link to="/auth" className="hover:text-primary">Sign in</Link>
            </nav>
          </div>
          <div className="border-t border-border px-4 py-4 text-center text-[11px] text-muted-foreground">
            © {new Date().getFullYear()} ROCKCBT. All rights reserved.
          </div>
        </footer>
      </div>
    </div>
  );
}
