import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { SUBJECTS, type ExamMode } from "@/lib/subjects";
import { SDASHAPI_SUBJECTS } from "@/lib/sdashapi";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ArrowLeft, Check, Clock, Hash, GraduationCap, CalendarDays, BookOpen, Loader2 } from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
import { cn } from "@/lib/utils";
import Logo from "@/components/Logo";
import studentReading from "@/assets/student-reading.webp";
import { StudyRoomBackground } from "@/components/StudyRoomScene";
import { useToast } from "@/hooks/use-toast";

const QUESTION_PRESETS = [10, 20, 40, 60];
type ExamType = "JAMB" | "WAEC" | "NECO";
type CatalogItem = { examination: ExamType; year: number; subject: string; name?: string };

const AI_EXAM_YEARS = Array.from({ length: 27 }, (_, index) => 1999 + index);
const LOCAL_SUBJECT_ID_OVERRIDES: Record<string, string> = {
  agriculture: "agricultural_science",
  crk: "crs",
};
const AI_SUBJECT_OPTIONS = SDASHAPI_SUBJECTS.map((subject) => ({
  id: LOCAL_SUBJECT_ID_OVERRIDES[subject.id] || subject.id,
  name: subject.name,
}));

const subjectIcon = (name: string) => {
  const key = name.toLowerCase().replace(/[^a-z]/g, "");
  const aliases: Record<string, string> = {
    englishlanguage: "english", christianreligiousstudies: "crs",
    islamicreligiousstudies: "irs", financialaccounting: "accounting",
    agriculturalscience: "agricultural_science",
  };
  const id = aliases[key] || key;
  return SUBJECTS.find((subject) => subject.id.replace(/_/g, "") === id.replace(/_/g, ""))?.icon || BookOpen;
};

const SelectSubjects = () => {
  const [searchParams] = useSearchParams();
  const mode = (searchParams.get("mode") || "practice") as ExamMode;
  const preselected = searchParams.get("subject");
  const focusTopic = searchParams.get("topic")?.trim() || "";
  const navigate = useNavigate();
  const { toast } = useToast();
  const shouldReduceMotion = useReducedMotion();

  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [catalogProvider, setCatalogProvider] = useState<"local" | "sdashapi">("local");
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState("");
  const [examination, setExamination] = useState<ExamType | "">("");
  const [selectedYear, setSelectedYear] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [customMinutes, setCustomMinutes] = useState("60");
  const [questionCounts, setQuestionCounts] = useState<Record<string, string>>({});
  const [adaptivePractice, setAdaptivePractice] = useState(false);
  const subjectSectionRef = useRef<HTMLDivElement>(null);
  const questionSectionRef = useRef<HTMLDivElement>(null);

  const isMock = mode === "mock";
  const maxSubjects = isMock ? 4 : 1;
  const totalQuestionCount = selected.reduce((total, subject) => total + (Number(questionCounts[subject]) || 0), 0);
  const maxQuestionsPerSubject = catalogProvider === "sdashapi" ? 50 : 60;
  const maxTotalQuestions = catalogProvider === "sdashapi" ? 200 : 720;
  const getSubjectLabel = (subject: string) =>
    AI_SUBJECT_OPTIONS.find((item) => item.id === subject)?.name ||
    catalog.find((item) => item.subject === subject)?.name ||
    subject;

  useEffect(() => {
    let active = true;
    const applyCatalog = (availableCatalog: CatalogItem[]) => {
      setCatalog(availableCatalog);
      if (preselected) {
        const match = availableCatalog.find((item) =>
          item.subject.toLowerCase() === preselected.toLowerCase() ||
          item.name?.toLowerCase() === preselected.toLowerCase()
        );
        if (match) {
          setExamination(match.examination);
          setSelectedYear(String(match.year));
          setSelected([match.subject]);
        }
      } else if (mode === "revision" && availableCatalog.length > 0) {
        const firstAvailableExam = availableCatalog.find((item) => item.examination === "JAMB") || availableCatalog[0];
        setExamination(firstAvailableExam.examination);
      }
    };
    const loadCatalog = async () => {
      setCatalogLoading(true);
      const { data: providerData, error: providerError } = await supabase.functions.invoke("sdashapi-catalog", { body: {} });
      if (!active) return;
      if (!providerError && providerData?.active === true && Array.isArray(providerData.catalog)) {
        setCatalogProvider("sdashapi");
        applyCatalog(providerData.catalog as CatalogItem[]);
      } else {
        // The SdashAPI catalogue function may not be deployed until provider activation.
        // Keep the unified setup usable with the existing local question bank in the meantime.
        const { data, error } = await supabase.functions.invoke("cbt-catalog", { body: {} });
        if (!active) return;
        if (error || !Array.isArray(data?.catalog)) {
          setCatalogError(
            data?.error ||
            error?.message ||
            providerData?.message ||
            providerError?.message ||
            "We could not load available examinations."
          );
        } else {
          setCatalogProvider("local");
          applyCatalog(data.catalog as CatalogItem[]);
        }
      }
      setCatalogLoading(false);
    };
    void loadCatalog();
    return () => { active = false; };
  }, []);

  // Local AI mode exposes the supported year range even when the verified
  // question bank has no rows for a particular year yet. Revision remains bank-only.
  const availableYears = useMemo(() => {
    const bankYears = catalog
      .filter((item) => item.examination === examination)
      .map((item) => Number(item.year))
      .filter((year) => Number.isInteger(year) && year > 0);
    const years = catalogProvider === "local" && mode !== "revision"
      ? [...bankYears, ...AI_EXAM_YEARS]
      : bankYears;
    return [...new Set(years)].sort((a, b) => b - a);
  }, [catalog, catalogProvider, examination, mode]);

  // For local practice/CBT/mock, every supported subject can be generated on
  // demand. Revision still shows only subjects with existing reviewable content.
  const availableSubjects = useMemo(() => {
    if (!examination || !selectedYear) return [];
    if (catalogProvider === "local" && mode !== "revision") {
      return [...AI_SUBJECT_OPTIONS]
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((item) => item.id);
    }
    const rows = catalog.filter((item) => item.examination === examination && String(item.year) === selectedYear);
    return [...new Map(rows.map((item) => [item.subject.toLowerCase(), item.subject])).values()]
      .sort((a, b) => a.localeCompare(b));
  }, [catalog, catalogProvider, examination, mode, selectedYear]);

  useEffect(() => {
    setQuestionCounts((current) => {
      const next = { ...current };
      selected.forEach((subject) => { if (!next[subject]) next[subject] = "10"; });
      return next;
    });
  }, [selected]);

  const toggleSubject = (name: string) => {
    if (selected.includes(name)) {
      setSelected(selected.filter((item) => item !== name));
    } else if (selected.length < maxSubjects) {
      setSelected([...selected, name]);
      setQuestionCounts((current) => ({ ...current, [name]: current[name] || "10" }));
    }
  };

  useEffect(() => {
    if (selected.length > 0) {
      const timer = window.setTimeout(() => {
        questionSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 180);
      return () => window.clearTimeout(timer);
    }
  }, [selected]);

  const handleExamChange = (value: ExamType) => {
    setExamination(value);
    setSelectedYear("");
    setSelected([]);
  };

  const handleYearChange = (value: string) => {
    setSelectedYear(value);
    setSelected([]);
    window.setTimeout(() => {
      subjectSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 180);
  };

  const handleStart = () => {
    if (!examination || !selectedYear || selected.length === 0) return;
    const isTimedMode = mode === "cbt" || mode === "mock";
    const parsedCustomMinutes = Number(customMinutes);
    const counts = Object.fromEntries(selected.map((subject) => [subject, Number(questionCounts[subject])]));
    const invalidSubject = selected.find((subject) => !Number.isInteger(counts[subject]) || counts[subject] < 1 || counts[subject] > maxQuestionsPerSubject);
    if (invalidSubject) {
      toast({ title: "Check the question count", description: `Enter between 1 and ${maxQuestionsPerSubject} questions for ${getSubjectLabel(invalidSubject)}.`, variant: "destructive" });
      return;
    }
    if (totalQuestionCount < 1 || totalQuestionCount > maxTotalQuestions) {
      toast({ title: "Invalid total question count", description: `The combined exam must contain no more than ${maxTotalQuestions} questions.`, variant: "destructive" });
      return;
    }
    if (isTimedMode && (!Number.isInteger(parsedCustomMinutes) || parsedCustomMinutes < 1 || parsedCustomMinutes > 1440)) {
      toast({ title: "Choose a valid duration", description: "Enter a duration between 1 and 1,440 minutes.", variant: "destructive" });
      return;
    }
    const params = new URLSearchParams({
      mode,
      examination,
      year: selectedYear,
      subjects: selected.join(","),
      counts: JSON.stringify(counts),
      count: String(totalQuestionCount),
      ...(isTimedMode ? { timer: String(parsedCustomMinutes) } : {}),
      adaptive: String(adaptivePractice && catalogProvider === "local" && (mode === "practice" || mode === "revision")),
      provider: catalogProvider === "sdashapi" ? "sdashapi" : "local",
      ...(focusTopic ? { topic: focusTopic } : {}),
    });
    navigate(`/exam?${params.toString()}`);
  };

  const examOptions: ExamType[] = ["JAMB", "WAEC", "NECO"];

  return (
    <div className="relative isolate min-h-screen overflow-x-clip">
      <StudyRoomBackground />
      <header className="sticky top-0 z-10 border-b border-white/60 bg-white/75 backdrop-blur-md">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center gap-3">
          <Button variant="ghost" size="icon" className="h-10 w-10" onClick={() => navigate("/dashboard")}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <Logo size="md" showText={false} />
          <span className="font-bold text-sm">Select {isMock ? "4 Subjects" : "Subjects"}</span>
        </div>
      </header>

      <main className="relative z-10 max-w-3xl mx-auto px-4 pt-4 pb-8 sm:pt-6 sm:pb-8">
        {focusTopic && (
          <section className="mb-5 rounded-2xl border border-blue-200 bg-blue-50 p-4 sm:p-5" aria-label="Focused topic practice">
            <p className="text-xs font-bold uppercase tracking-wider text-blue-800">Focused practice</p>
            <h2 className="mt-1 break-words text-lg font-extrabold text-slate-950">{focusTopic}</h2>
            <p className="mt-1 text-sm leading-5 text-slate-600">Your practice set will focus on this topic where published questions are available.</p>
          </section>
        )}
        <div className="relative mb-4 overflow-hidden rounded-2xl border border-white/80 bg-white/70 p-4 shadow-sm backdrop-blur-sm sm:mb-5 sm:p-5">
          <div className="relative z-10 w-[calc(100%-5rem)] sm:w-[calc(100%-8rem)]">
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-primary">Your study room</p>
            <h1 className="mt-1 text-base font-bold tracking-tight text-slate-900 sm:text-lg">
              {mode === "revision" ? "Review your practice" : "Choose your exam"}
            </h1>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 sm:text-sm">
              {mode === "revision"
                ? "Choose a subject to review. Questions due for review will appear first."
                : isMock
                  ? `Select exactly 4 subjects for your mock exam (${selected.length}/4 selected)`
                  : "Choose your examination, year and one subject to begin."}
            </p>
          </div>
          <img
            src={studentReading}
            alt=""
            aria-hidden="true"
            width={800}
            height={800}
            decoding="async"
            className="absolute -right-1 bottom-0 h-20 w-20 object-contain sm:right-1 sm:h-32 sm:w-32"
          />
        </div>

        {catalogLoading ? (
          <Card role="status" aria-live="polite" className="border-border/50"><CardContent className="p-6 flex items-center justify-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading available examinations…</CardContent></Card>
        ) : catalogError ? (
          <Card className="border-destructive/30"><CardContent className="p-4 text-sm text-destructive">{catalogError}</CardContent></Card>
        ) : (
          <motion.div
            initial={shouldReduceMotion ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.22, ease: "easeOut" }}
          >
            <div className="grid grid-cols-3 gap-3 mb-5">
              {examOptions.map((exam) => {
                const isSelected = examination === exam;
                const hasContent = catalog.some((item) => item.examination === exam);
                return (
                  <motion.div key={exam} whileTap={{ scale: 0.98 }}>
                    <Card
                      role="button"
                      tabIndex={0}
                      aria-pressed={isSelected}
                      onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); handleExamChange(exam); } }}
                      className={cn("h-full border-2 transition-all cursor-pointer shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2", isSelected ? "border-primary bg-primary/5 shadow-md" : "border-border/50 hover:border-primary/30", !hasContent && catalogProvider === "sdashapi" && "opacity-60")}
                      onClick={() => handleExamChange(exam)}
                    >
                      <CardContent className="min-h-[88px] p-4 text-center flex flex-col items-center justify-center">
                        <GraduationCap className="h-6 w-6 mx-auto mb-2 text-primary" />
                        <p className="text-sm font-semibold">{exam}</p>
                        {catalogProvider !== "sdashapi" && (
                          <p className="text-[11px] text-muted-foreground mt-1">{hasContent ? "ROCKCBT bank ready" : "AI practice available"}</p>
                        )}
                      </CardContent>
                    </Card>
                  </motion.div>
                );
              })}
            </div>


            {examination && (
              <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
                <Card className="border-border/50 shadow-sm">
                  <CardContent className="p-4 space-y-2">
                    <div className="flex items-center gap-2">
                      <CalendarDays className="h-4 w-4 text-primary" />
                      <Label className="text-sm font-semibold">Select Year</Label>
                    </div>
                    {availableYears.length === 0 ? (
                      <p className="pt-2 text-xs text-muted-foreground">No years are available for {examination} yet.</p>
                    ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 pt-2">
                      {availableYears.map((year) => {
                        const isSelected = selectedYear === String(year);
                        const isHot = year >= 2021;
                        return (
                          <motion.div key={year} whileTap={{ scale: 0.97 }}>
                            <Card
                              role="button"
                              tabIndex={0}
                              aria-label={`Select ${year}`}
                              aria-pressed={isSelected}
                              onClick={() => handleYearChange(String(year))}
                              onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); handleYearChange(String(year)); } }}
                              className={cn("relative min-h-[112px] cursor-pointer rounded-2xl border transition-all hover:border-primary/50 hover:shadow-sm", isSelected ? "border-primary bg-primary/5 ring-1 ring-primary/20" : "border-border/60")}
                            >
                              {isHot && <span className="absolute -top-2 right-2 rounded-full bg-primary px-2 py-0.5 text-[10px] font-bold text-primary-foreground">HOT</span>}
                              <CardContent className="flex min-h-[112px] flex-col items-center justify-center p-3 text-center">
                                <p className="text-2xl sm:text-3xl font-bold tracking-tight">{year}</p>
                                <p className="mt-1 text-sm text-muted-foreground">Questions</p>
                              </CardContent>
                            </Card>
                          </motion.div>
                        );
                      })}
                    </div>
                    )}
                    <p className="text-[10px] text-muted-foreground">{catalogProvider === "sdashapi" ? "SdashAPI publishes global subject and year lists. Exact question availability is checked securely when you start." : mode === "revision" ? "Choose a year to view subjects with existing revision questions." : "Choose any year from 1999–2025. If the question bank is empty, ROCKCBT will prepare original AI practice questions."}</p>
                  </CardContent>
                </Card>
              </motion.div>
            )}

            {examination && selectedYear && (
              <motion.div
                ref={subjectSectionRef}
                className="scroll-mt-24"
                initial={shouldReduceMotion ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.2, ease: "easeOut" }}
              >
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <h2 className="text-sm font-bold">Select {isMock ? "4 Subjects" : "Subjects"}</h2>
                    <p className="text-[11px] text-muted-foreground">{examination} · {selectedYear} · {selected.length}/{maxSubjects} selected</p>
                  </div>
                </div>
                {availableSubjects.length === 0 ? (
                  <Card className="border-dashed border-border/70"><CardContent className="p-5 text-center">
                    <BookOpen className="h-7 w-7 mx-auto mb-2 text-muted-foreground" />
                    <p className="text-sm font-semibold">No subjects available for {selectedYear}</p>
                    <p className="text-xs text-muted-foreground mt-1">There are no published {examination} questions for this year yet. Choose another year to continue.</p>
                  </CardContent></Card>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                    {availableSubjects.map((name) => {
                      const Icon = subjectIcon(getSubjectLabel(name));
                      const isSelected = selected.includes(name);
                      return (
                        <motion.div key={name} whileTap={{ scale: 0.97 }}>
                          <Card
                            role="button"
                            tabIndex={0}
                            aria-pressed={isSelected}
                            aria-label={`Select ${getSubjectLabel(name)}`}
                            onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); toggleSubject(name); } }}
                            className={cn("cursor-pointer transition-all border-2 shadow-sm hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2", isSelected ? "border-primary bg-primary/5 shadow-md" : "border-border/50 hover:border-primary/30")}
                            onClick={() => toggleSubject(name)}
                          >
                            <CardContent className="p-4 text-center relative">
                              {isSelected && <div className="absolute top-2 right-2 h-5 w-5 rounded-full bg-primary flex items-center justify-center"><Check className="h-3 w-3 text-primary-foreground" /></div>}
                              <Icon className="h-6 w-6 mx-auto mb-2 text-primary" />
                              <p className="text-sm font-medium">{getSubjectLabel(name)}</p>
                            </CardContent>
                          </Card>
                        </motion.div>
                      );
                    })}
                  </div>
                )}
              </motion.div>
            )}
          </motion.div>
        )}

        {selected.length > 0 && (
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
            {(mode === "practice" || mode === "revision") && catalogProvider === "local" && (
              <Card className={cn("border-2 shadow-sm transition-colors", adaptivePractice ? "border-primary/60 bg-primary/5" : "border-border/50")}>
                <CardContent className="p-4 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <Label className="text-sm font-semibold">Practice style</Label>
                      <p className="text-[11px] text-muted-foreground mt-1">Choose how ROCKCBT selects your questions.</p>
                    </div>
                    <span className="text-[10px] rounded-full bg-primary/10 text-primary px-2 py-1 font-semibold">Personalised</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <Button type="button" size="sm" variant={!adaptivePractice ? "default" : "outline"} onClick={() => setAdaptivePractice(false)} className="h-auto min-h-10 whitespace-normal text-xs">Standard practice</Button>
                    <Button type="button" size="sm" variant={adaptivePractice ? "default" : "outline"} onClick={() => setAdaptivePractice(true)} className="h-auto min-h-10 whitespace-normal text-xs">Adaptive practice</Button>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    {adaptivePractice
                      ? "Questions adjust to your topic performance: extra support for weaker topics and harder questions as your mastery improves."
                      : "Questions are selected using the normal balanced question mix."}
                  </p>
                </CardContent>
              </Card>
            )}

            <Card ref={questionSectionRef} className="scroll-mt-24 border-border/50 shadow-sm">
              <CardContent className="p-4 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2"><Hash className="h-4 w-4 text-primary" /><Label className="text-sm font-semibold">{isMock ? "Questions per Subject" : "Number of Questions"}</Label></div>
                  <span className="text-xs font-semibold text-primary">{totalQuestionCount} total</span>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {selected.map((subject) => (
                    <div
                      key={subject}
                      className="min-w-0 rounded-xl border border-border/60 bg-muted/20 p-3 sm:p-4"
                    >
                      <Label htmlFor={`question-count-${subject}`} className="mb-2 block text-sm font-semibold">
                        {getSubjectLabel(subject)}
                      </Label>
                      <div className="flex items-center gap-3">
                        <Input
                          id={`question-count-${subject}`}
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={maxQuestionsPerSubject}
                          step={1}
                          value={questionCounts[subject] ?? ""}
                          onChange={(event) => setQuestionCounts((current) => ({
                            ...current,
                            [subject]: event.target.value,
                          }))}
                          className="h-12 min-w-0 flex-1 text-base tabular-nums"
                          placeholder="Enter questions"
                          aria-describedby={`question-count-help-${subject}`}
                        />
                        <span className="shrink-0 text-xs text-muted-foreground">questions</span>
                      </div>
                      <p id={`question-count-help-${subject}`} className="mt-2 text-xs text-muted-foreground">
                        Enter 1–{maxQuestionsPerSubject}
                      </p>
                    </div>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">
                  Enter the number of questions you want for each subject. You can clear and replace any value; the combined total updates automatically.
                </p>
              </CardContent>
            </Card>

            {(mode === "cbt" || mode === "mock") && (
            <Card className="border-border/50 shadow-sm">
              <CardContent className="p-4">
                <div className="flex items-center gap-2 mb-3"><Clock className="h-4 w-4 text-primary" /><Label className="text-sm font-semibold">Set Exam Duration</Label></div>
                <div className="flex flex-wrap gap-2 mb-3">
                  {[30, 45, 60, 90, 120].map((minutes) => (
                    <Button key={minutes} type="button" size="sm" variant={Number(customMinutes) === minutes ? "default" : "outline"} className="h-11 text-xs" onClick={() => setCustomMinutes(String(minutes))}>
                      {minutes} min
                    </Button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <Input type="text" inputMode="numeric" value={customMinutes} onChange={(e) => setCustomMinutes(e.target.value.replace(/\D/g, "").slice(0, 4))} className="h-11 w-28 text-sm" placeholder="60" />
                  <span className="text-xs text-muted-foreground">minutes — choose a preset or enter any duration</span>
                </div>
              </CardContent>
            </Card>
            )}

            <div className="flex justify-center">
              <Button onClick={handleStart} disabled={!examination || !selectedYear || selected.length === 0 || (isMock && selected.length !== 4) || selected.some((subject) => !Number.isInteger(Number(questionCounts[subject])) || Number(questionCounts[subject]) < 1 || Number(questionCounts[subject]) > maxQuestionsPerSubject) || ((mode === "cbt" || mode === "mock") && (!Number.isInteger(Number(customMinutes)) || Number(customMinutes) < 1 || Number(customMinutes) > 1440))} className="min-h-12 w-full px-6 text-sm font-semibold shadow-md transition-transform active:scale-[0.99] sm:w-auto sm:min-w-56">
                Start {mode === "practice" ? "Practice" : mode === "cbt" ? "Exam" : mode === "mock" ? "Mock Exam" : "Revision"} — {totalQuestionCount} Questions
              </Button>
            </div>
          </motion.div>
        )}

      </main>
    </div>
  );
};

export default SelectSubjects;
