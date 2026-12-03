import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, BookMarked, BookOpen, Search, Trash2, Sparkles, Clock3, GraduationCap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";

type SavedLesson = { title: string; content: string; savedAt: string };

const STORAGE_KEY = "rockcbt-saved-tutor-lessons";

const SavedTutorLessons = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [lessons, setLessons] = useState<SavedLesson[]>([]);
  const [search, setSearch] = useState("");
  const [openLesson, setOpenLesson] = useState<number | null>(null);

  useEffect(() => {
    try {
      const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || "[]");
      if (Array.isArray(stored)) {
        setLessons(stored.filter((item): item is SavedLesson =>
          item && typeof item.title === "string" && typeof item.content === "string" && typeof item.savedAt === "string"
        ));
      }
    } catch {
      toast({ title: "Saved lessons unavailable", description: "This browser could not read your saved lessons.", variant: "destructive" });
    }
  }, [toast]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return lessons;
    return lessons.filter(item => (item.title + " " + item.content).toLowerCase().includes(term));
  }, [lessons, search]);

  const removeLesson = (index: number) => {
    const next = lessons.filter((_, itemIndex) => itemIndex !== index);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(new Event("rockcbt:saved-lessons-updated"));
      setLessons(next);
      setOpenLesson(null);
      toast({ title: "Lesson deleted", description: "The saved explanation was removed from this device." });
    } catch {
      toast({ title: "Could not delete lesson", description: "Browser storage is unavailable.", variant: "destructive" });
    }
  };

  return (
    <main className="min-h-[calc(100dvh-5.25rem)] bg-background">
      <header className="sticky top-0 z-20 border-b border-border/70 bg-card/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-3 py-3 sm:px-5">
          <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0 rounded-xl" onClick={() => navigate("/ai-tutor")} aria-label="Back to AI Tutor">
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><BookMarked className="h-4 w-4" /></div>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-sm font-bold text-foreground sm:text-base">My saved lessons</h1>
            <p className="truncate text-xs text-muted-foreground">Your personal study collection</p>
          </div>
          <span className="rounded-full bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary">{lessons.length} saved</span>
        </div>
      </header>

      <div className="mx-auto max-w-5xl space-y-6 px-3 py-5 sm:px-5 sm:py-7">
        <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#1E40AF] via-[#1D4ED8] to-[#2563EB] p-5 text-white shadow-lg shadow-blue-950/10 sm:p-7">
          <div aria-hidden="true" className="pointer-events-none absolute -right-8 -top-12 h-44 w-44 rounded-full bg-white/10 blur-3xl" />
          <div className="relative max-w-2xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.12em]"><Sparkles className="h-3.5 w-3.5" /> Your learning library</span>
            <h2 className="mt-4 text-2xl font-extrabold tracking-tight sm:text-3xl">Keep the lessons that move you forward.</h2>
            <p className="mt-2 max-w-xl text-sm leading-6 text-blue-100 sm:text-[15px]">Revisit explanations, revise key ideas and pick up where your learning left off.</p>
          </div>
        </section>

        <div className="relative">
          <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search saved lessons or explanations…" aria-label="Search saved lessons" className="h-12 rounded-xl bg-card pl-10 text-base" />
        </div>

        {lessons.length === 0 ? (
          <Card className="rounded-2xl border-dashed shadow-none">
            <CardContent className="flex flex-col items-center px-5 py-12 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary"><BookOpen className="h-7 w-7" /></div>
              <h3 className="mt-4 text-base font-bold">Your study collection starts here</h3>
              <p className="mt-2 max-w-sm text-sm leading-6 text-muted-foreground">When the AI Tutor explains something useful, choose “Save lesson” and it will appear here for quick revision.</p>
              <Button className="mt-5 h-10 rounded-xl" onClick={() => navigate("/ai-tutor")}><GraduationCap className="mr-2 h-4 w-4" /> Open AI Tutor</Button>
            </CardContent>
          </Card>
        ) : filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border px-4 py-12 text-center">
            <Search className="mx-auto h-8 w-8 text-muted-foreground" />
            <p className="mt-3 text-sm font-semibold">No lessons match that search</p>
            <p className="mt-1 text-xs text-muted-foreground">Try a different topic or keyword.</p>
          </div>
        ) : (
          <section className="space-y-3" aria-label="Saved lessons">
            <div className="flex items-center justify-between gap-3">
              <div><h3 className="text-sm font-bold text-foreground">Your lessons</h3><p className="mt-0.5 text-xs text-muted-foreground">Select a lesson to expand its full explanation.</p></div>
              <span className="text-xs tabular-nums text-muted-foreground">{filtered.length} {filtered.length === 1 ? "result" : "results"}</span>
            </div>
            {filtered.map((lesson) => {
              const originalIndex = lessons.indexOf(lesson);
              const expanded = openLesson === originalIndex;
              return (
                <Card key={lesson.savedAt + lesson.title + originalIndex} className="overflow-hidden rounded-2xl border-border/80 shadow-sm">
                  <CardContent className="p-0">
                    <div className="flex items-start gap-3 p-4 sm:p-5">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><BookOpen className="h-5 w-5" /></div>
                      <button type="button" className="min-w-0 flex-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 rounded-lg" aria-expanded={expanded} onClick={() => setOpenLesson(expanded ? null : originalIndex)}>
                        <h4 className="text-sm font-bold leading-6 text-foreground sm:text-base">{lesson.title}</h4>
                        <p className="mt-1 line-clamp-2 whitespace-pre-wrap break-words text-xs leading-5 text-muted-foreground">{lesson.content}</p>
                        <span className="mt-2 inline-flex items-center gap-1.5 text-[11px] text-muted-foreground"><Clock3 className="h-3 w-3" /> Saved {new Date(lesson.savedAt).toLocaleDateString()}</span>
                      </button>
                      <Button type="button" variant="ghost" size="icon" className="h-9 w-9 shrink-0 rounded-xl text-muted-foreground hover:text-destructive" aria-label={"Delete " + lesson.title} onClick={() => removeLesson(originalIndex)}><Trash2 className="h-4 w-4" /></Button>
                    </div>
                    {expanded && <div className="border-t border-border/70 bg-muted/20 px-4 py-4 sm:px-5">
                      <div className="whitespace-pre-wrap break-words text-sm leading-7 text-foreground">{lesson.content}</div>
                      <div className="mt-4 flex flex-wrap gap-2">
                        <Button type="button" size="sm" className="h-9 rounded-xl" onClick={() => navigate("/ai-tutor", { state: { revisionPrompt: `Help me revise this saved lesson. Use it as context, explain any difficult part clearly, then ask me one exam-style question to check my understanding.\n\nLesson: ${lesson.title}\n\n${lesson.content}` } })}><GraduationCap className="mr-2 h-4 w-4" /> Revise with AI Tutor</Button>
                        <Button type="button" size="sm" variant="outline" className="h-9 rounded-xl" onClick={() => removeLesson(originalIndex)}><Trash2 className="mr-2 h-3.5 w-3.5" /> Delete lesson</Button>
                      </div>
                    </div>}
                  </CardContent>
                </Card>
              );
            })}
          </section>
        )}
        <p className="text-center text-[11px] leading-5 text-muted-foreground">Saved lessons are stored in this browser on this device. They are not synced to other devices.</p>
      </div>
    </main>
  );
};

export default SavedTutorLessons;
