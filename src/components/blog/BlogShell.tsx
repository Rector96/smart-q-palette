import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, BookOpen, GraduationCap, Home, Sparkles } from "lucide-react";

export default function BlogShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-background lg:grid lg:grid-cols-[252px_minmax(0,1fr)]">
      <aside className="sticky top-0 z-40 hidden h-screen flex-col border-r bg-card/95 px-5 py-7 backdrop-blur lg:flex">
        <Link to="/blog" className="flex items-center gap-3 rounded-xl px-2 py-2" aria-label="ROCKCBT Learning Hub home">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-primary-foreground"><BookOpen className="h-5 w-5" /></span>
          <span><span className="block text-base font-extrabold tracking-tight">ROCKCBT</span><span className="block text-[11px] font-medium uppercase tracking-[.16em] text-muted-foreground">Learning Hub</span></span>
        </Link>
        <p className="mb-3 mt-10 px-3 text-[10px] font-bold uppercase tracking-[.2em] text-muted-foreground">Explore</p>
        <nav aria-label="Learning Hub navigation" className="space-y-1">
          <Link to="/blog" className="flex items-center gap-3 rounded-xl bg-primary/10 px-3 py-3 text-sm font-semibold text-primary"><BookOpen className="h-4 w-4" /> Learning Hub</Link>
          <Link to="/blog#topics" className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"><Sparkles className="h-4 w-4" /> Browse topics</Link>
          <Link to="/" className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"><Home className="h-4 w-4" /> ROCKCBT home</Link>
        </nav>
        <div className="mt-auto rounded-2xl border bg-muted/40 p-4">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-background text-primary"><GraduationCap className="h-5 w-5" /></span>
          <h2 className="mt-3 text-sm font-bold">Ready to practise?</h2>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">Turn each lesson into progress with exam-style questions.</p>
          <Link to="/select-subjects?mode=practice" className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-primary">Start free practice <ArrowUpRight className="h-3.5 w-3.5" /></Link>
        </div>
        <Link to="/auth" className="mt-5 px-3 text-xs font-medium text-muted-foreground hover:text-primary">Sign in to ROCKCBT</Link>
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-40 flex items-center justify-between border-b bg-background/95 px-4 py-3 backdrop-blur lg:hidden">
          <Link to="/blog" className="flex items-center gap-2 font-extrabold tracking-tight"><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground"><BookOpen className="h-4 w-4" /></span><span>ROCKCBT <span className="font-medium text-muted-foreground">Learning Hub</span></span></Link>
          <Link to="/select-subjects?mode=practice" className="rounded-full bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground">Free practice</Link>
        </header>
        {children}
      </div>
    </div>
  );
}
