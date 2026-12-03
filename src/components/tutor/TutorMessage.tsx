import { useEffect, useRef, useState } from "react";
import { BookOpen, Bookmark, BookmarkCheck, Copy, Lightbulb, Pencil, RotateCcw, Send, Sparkles } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";

export type TutorLesson = {
  type: "lesson";
  title: string;
  summary: string;
  cards: { badge: string; heading: string; explanation: string; formula: string | null; is_final_answer: boolean }[];
  callout: { label: string; text: string };
  practice: { question: string; hint: string };
};
export type TutorChat = { type: "chat"; message: string };
export type TutorStructured = TutorLesson | TutorChat;

type MathJaxRuntime = {
  typesetPromise?: (elements?: HTMLElement[]) => Promise<void>;
  typesetClear?: (elements?: HTMLElement[]) => void;
  tex?: { inlineMath: string[][]; displayMath: string[][]; packages: { "[+]": string[] } };
  options?: { skipHtmlTags: string[] };
  startup?: { typeset: boolean };
};
type LoadedMathJax = MathJaxRuntime & { typesetPromise: (elements?: HTMLElement[]) => Promise<void> };

declare global {
  interface Window {
    MathJax?: MathJaxRuntime;
    __rockcbtMathJaxPromise?: Promise<LoadedMathJax>;
  }
}

const isMathJaxLoaded = (value: MathJaxRuntime | undefined): value is LoadedMathJax =>
  typeof value?.typesetPromise === "function";

function loadMathJax(): Promise<LoadedMathJax> {
  if (isMathJaxLoaded(window.MathJax)) return Promise.resolve(window.MathJax);
  if (window.__rockcbtMathJaxPromise) return window.__rockcbtMathJaxPromise;
  window.MathJax = {
    tex: { inlineMath: [["\\(", "\\)"]], displayMath: [["\\[", "\\]"]], packages: { "[+]": ["ams"] } },
    options: { skipHtmlTags: ["script", "noscript", "style", "textarea", "pre", "code"] },
    startup: { typeset: false },
  };
  window.__rockcbtMathJaxPromise = new Promise<LoadedMathJax>((resolve, reject) => {
    const resolveLoadedMathJax = () => {
      if (isMathJaxLoaded(window.MathJax)) resolve(window.MathJax);
      else reject(new Error("MathJax loaded without a formula renderer."));
    };
    const existing = document.getElementById("rockcbt-mathjax") as HTMLScriptElement | null;
    if (existing) {
      existing.addEventListener("load", resolveLoadedMathJax, { once: true });
      existing.addEventListener("error", reject, { once: true });
      return;
    }
    const script = document.createElement("script");
    script.id = "rockcbt-mathjax";
    script.src = "https://cdn.jsdelivr.net/npm/mathjax@3/es5/tex-mml-chtml.js";
    script.async = true;
    script.onload = resolveLoadedMathJax;
    script.onerror = reject;
    document.head.appendChild(script);
  });
  return window.__rockcbtMathJaxPromise;
}

function FormulaDisplay({ formula }: { formula: string }) {
  const formulaRef = useRef<HTMLDivElement>(null);
  const [mathReady, setMathReady] = useState(false);
  const [mathFailed, setMathFailed] = useState(false);
  useEffect(() => {
    const formulaElement = formulaRef.current;
    if (!formulaElement) return;
    let cancelled = false;
    setMathReady(false);
    setMathFailed(false);
    loadMathJax().then(async (mathJax) => {
      if (cancelled) return;
      await mathJax.typesetPromise([formulaElement]);
      if (!cancelled) setMathReady(true);
    }).catch(() => { if (!cancelled) setMathFailed(true); });
    return () => {
      cancelled = true;
      const mathJax = window.MathJax;
      if (mathJax?.typesetClear) mathJax.typesetClear([formulaElement]);
    };
  }, [formula]);
  return (
    <div className="mt-3 overflow-x-auto rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50 via-white to-violet-50 px-4 py-4 text-center shadow-inner dark:border-amber-900 dark:from-amber-950/30 dark:via-slate-950 dark:to-violet-950/30">
      <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-violet-700 dark:text-violet-300">Mathematical formula</div>
      {mathFailed ? <code className="mt-3 block whitespace-pre-wrap break-words text-base font-semibold text-slate-950 dark:text-slate-100">{formula}</code> : <div ref={formulaRef} className="mt-3 min-h-9 text-xl font-semibold text-slate-950 dark:text-slate-100 sm:text-2xl" aria-label={`Mathematical formula ${formula}`}>{`\\[${formula}\\]`}</div>}
      {!mathReady && !mathFailed && <p className="mt-1 text-[10px] text-muted-foreground">Formatting equation…</p>}
      {mathFailed && <p className="mt-2 text-[10px] text-muted-foreground">Plain-text formula shown because equation formatting is unavailable.</p>}
    </div>
  );
}

export function TutorMessage({
  response,
  onPracticeAnswer,
  onFollowUp,
  onRetry,
}: {
  response: TutorStructured;
  onPracticeAnswer: (answer: string) => void;
  onFollowUp: (prompt: string) => void;
  onRetry: () => void;
}) {
  const [hintOpen, setHintOpen] = useState(false);
  const [answer, setAnswer] = useState("");
  const [isSaved, setIsSaved] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    if (response.type !== "lesson") { setIsSaved(false); return; }
    const content = [response.title, response.summary, ...response.cards.map((card, index) => (index + 1) + ". " + card.heading + "\n" + card.explanation + (card.formula ? "\nFormula: " + card.formula : "")), (response.callout?.label || "Exam tip") + ": " + (response.callout?.text || ""), response.practice ? "Practice: " + response.practice.question + "\nHint: " + response.practice.hint : ""].filter(Boolean).join("\n\n");
    const sync = () => { try { const stored = JSON.parse(window.localStorage.getItem("rockcbt-saved-tutor-lessons") || "[]"); setIsSaved(Array.isArray(stored) && stored.some((item: { content?: string } | null) => item?.content === content)); } catch { setIsSaved(false); } };
    sync();
    window.addEventListener("rockcbt:saved-lessons-updated", sync);
    window.addEventListener("storage", sync);
    return () => { window.removeEventListener("rockcbt:saved-lessons-updated", sync); window.removeEventListener("storage", sync); };
  }, [response]);

  if (response.type === "chat") {
    return (
      <div className="flex items-start gap-3">
        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <Sparkles className="h-4 w-4" />
        </div>
        <p className="min-w-0 whitespace-pre-wrap text-[15px] leading-7 text-foreground">{response.message}</p>
      </div>
    );
  }

  const lessonText = [response.title, response.summary, ...response.cards.map((card, index) => (index + 1) + ". " + card.heading + "\n" + card.explanation + (card.formula ? "\nFormula: " + card.formula : "")), (response.callout?.label || "Exam tip") + ": " + (response.callout?.text || ""), response.practice ? "Practice: " + response.practice.question + "\nHint: " + response.practice.hint : ""].filter(Boolean).join("\n\n");

  const copyLesson = async () => {
    try {
      await navigator.clipboard.writeText(lessonText);
      toast({ title: "Lesson copied", description: "You can paste this explanation into your notes." });
    } catch {
      toast({ title: "Copy unavailable", description: "Your browser blocked clipboard access.", variant: "destructive" });
    }
  };

  const saveLesson = () => {
    try {
      const key = "rockcbt-saved-tutor-lessons";
      const previous = JSON.parse(window.localStorage.getItem(key) || "[]");
      const saved = Array.isArray(previous) ? previous : [];
      if (!saved.some((item: { content?: string }) => item?.content === lessonText)) {
        saved.unshift({ title: response.title, content: lessonText, savedAt: new Date().toISOString() });
        window.localStorage.setItem(key, JSON.stringify(saved.slice(0, 50)));
      }
      setIsSaved(true);
      window.dispatchEvent(new Event("rockcbt:saved-lessons-updated"));
      toast({ title: "Lesson saved", description: "Saved in this browser on this device." });
    } catch {
      toast({ title: "Could not save lesson", description: "Browser storage is unavailable.", variant: "destructive" });
    }
  };

  return (
    <div className="w-full min-w-0 space-y-5">
      <section className="relative overflow-hidden rounded-2xl border border-primary/15 bg-gradient-to-br from-violet-100/90 via-white to-indigo-50/70 dark:from-violet-950/35 dark:via-card dark:to-indigo-950/20 p-4 sm:p-5">
        <div aria-hidden="true" className="pointer-events-none absolute -right-8 -top-10 h-28 w-28 rounded-full bg-primary/10 blur-2xl" />
        <div className="relative">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-violet-200 bg-white/90 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-violet-700 dark:border-violet-900 dark:bg-slate-950/80 dark:text-violet-300">
            <BookOpen className="h-3.5 w-3.5" /> Your lesson
          </div>
          <h2 className="text-xl font-extrabold leading-tight tracking-tight text-foreground sm:text-2xl">{response.title}</h2>
          <p className="mt-2 max-w-3xl text-sm leading-7 text-muted-foreground sm:text-[15px]">{response.summary}</p>
          <div className="mt-4 flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <span className="h-1.5 w-1.5 rounded-full bg-primary" />
            {response.cards.length} learning steps
            <span aria-hidden="true">·</span>
            Read at your own pace
          </div>
        </div>
      </section>

      <div className="space-y-3" aria-label="Lesson explanation">
        {response.cards.map((card, index) => (
          <article
            key={index}
            className={`relative min-w-0 overflow-hidden rounded-2xl border p-4 shadow-sm transition-colors sm:p-5 ${
              card.is_final_answer
                ? "border-emerald-300/80 bg-emerald-50/70 dark:border-emerald-800 dark:bg-emerald-950/25"
                : "border-border/80 bg-card"
            }`}
          >
            <div className="flex items-start gap-3">
              <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-sm font-extrabold ${
                card.is_final_answer
                  ? "bg-emerald-600 text-white"
                  : "bg-primary/10 text-primary"
              }`}>
                {card.is_final_answer ? <Sparkles className="h-4 w-4" /> : index + 1}
              </div>
              <div className="min-w-0 flex-1">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
                    {card.badge || (card.is_final_answer ? "Remember this" : `Step ${index + 1}`)}
                  </span>
                  {card.is_final_answer && (
                    <span className="rounded-full bg-emerald-600/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
                      Final answer
                    </span>
                  )}
                </div>
                <h3 className="text-[15px] font-bold leading-6 text-foreground sm:text-base">{card.heading}</h3>
                <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-7 text-muted-foreground sm:text-[15px]">{card.explanation}</p>
                {card.formula && <FormulaDisplay formula={card.formula} />}
              </div>
            </div>
          </article>
        ))}
      </div>

      <aside className="rounded-2xl border border-amber-300/60 bg-amber-50/80 p-4 dark:border-amber-900/70 dark:bg-amber-950/25 sm:p-5">
        <div className="flex items-center gap-2 text-sm font-bold text-amber-950 dark:text-amber-200">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-500/15"><Lightbulb className="h-4 w-4" /></span>
          {response.callout?.label || "Exam tip"}
        </div>
        <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-7 text-amber-950 dark:text-amber-100">{response.callout?.text}</p>
      </aside>

      {response.practice && (
        <section className="overflow-hidden rounded-2xl border border-primary/20 bg-card shadow-sm">
          <div className="flex items-center gap-3 border-b border-border/70 bg-primary/[0.06] px-4 py-3.5 sm:px-5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary"><Pencil className="h-4 w-4" /></div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-foreground">Quick knowledge check</h3>
              <p className="text-xs text-muted-foreground">Try it yourself before moving on</p>
            </div>
          </div>
          <div className="space-y-3 p-4 sm:p-5">
            <p className="text-sm font-semibold leading-7 text-foreground sm:text-[15px]">{response.practice.question}</p>
            <button
              type="button"
              aria-expanded={hintOpen}
              onClick={() => setHintOpen(v => !v)}
              className="inline-flex min-h-9 items-center gap-2 rounded-lg px-2 text-xs font-semibold text-primary transition-colors hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
            >
              <Lightbulb className="h-3.5 w-3.5" /> {hintOpen ? "Hide hint" : "Need a hint?"}
            </button>
            {hintOpen && (
              <p className="rounded-xl border border-primary/10 bg-primary/[0.05] p-3 text-sm leading-6 text-foreground">{response.practice.hint}</p>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (answer.trim()) {
                  onPracticeAnswer(answer.trim());
                  setAnswer("");
                }
              }}
              className="flex min-w-0 flex-col gap-2 sm:flex-row"
            >
              <input
                value={answer}
                onChange={e => setAnswer(e.target.value)}
                placeholder="Write your answer…"
                aria-label="Your answer to the knowledge check"
                className="h-11 min-w-0 flex-1 rounded-xl border border-input bg-background px-3 text-base text-foreground outline-none transition-shadow placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1"
              />
              <Button type="submit" disabled={!answer.trim()} className="h-11 w-full rounded-xl sm:w-auto">
                <Send className="mr-2 h-4 w-4" /> Check answer
              </Button>
            </form>
          </div>
        </section>
      )}

      <div className="flex flex-wrap items-center gap-2 border-t border-border/70 pt-4" aria-label="Lesson actions">
        <Button type="button" size="sm" variant="outline" onClick={() => void copyLesson()} className="h-9 rounded-xl"><Copy className="mr-2 h-3.5 w-3.5" /> Copy lesson</Button>
        <Button type="button" size="sm" variant="outline" onClick={saveLesson} disabled={isSaved} className="h-9 rounded-xl">
          {isSaved ? <BookmarkCheck className="mr-2 h-3.5 w-3.5" /> : <Bookmark className="mr-2 h-3.5 w-3.5" />}
          {isSaved ? "Saved on this device" : "Save lesson"}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onRetry} className="h-9 rounded-xl"><RotateCcw className="mr-2 h-3.5 w-3.5" /> Ask again</Button>
        <p className="w-full text-[11px] leading-5 text-muted-foreground">Saved lessons stay in this browser on this device.</p>
      </div>

      <section className="space-y-3 border-t border-border/70 pt-4" aria-label="Continue learning">
        <div>
          <p className="text-sm font-bold text-foreground">Keep learning</p>
          <p className="mt-0.5 text-xs text-muted-foreground">Choose what you would like your tutor to do next.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {[
            { label: "Explain more simply", prompt: "Please explain that lesson again in simpler words, as if teaching a beginner." },
            { label: "Give me an example", prompt: "Give me another practical, step-by-step example of this lesson." },
            { label: "Quiz me", prompt: "Give me three short exam-style questions on this lesson, one at a time." },
          ].map(item => (
            <button
              key={item.label}
              type="button"
              onClick={() => onFollowUp(item.prompt)}
              className="min-h-10 rounded-full border border-border bg-background px-3.5 py-2 text-xs font-semibold text-foreground transition-colors hover:border-primary/40 hover:bg-primary/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 sm:text-sm"
            >
              {item.label}
            </button>
          ))}
        </div>
        <p className="flex items-center gap-2 text-[11px] leading-5 text-muted-foreground"><Sparkles className="h-3.5 w-3.5 shrink-0 text-primary" /> Keep going — every question is progress.</p>
      </section>
    </div>
  );
}
