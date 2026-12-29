import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Clock, ArrowLeft, ArrowRight, Send, CheckCircle2, XCircle, Loader2, Zap, Volume2, VolumeX } from "lucide-react";
import PageLoader from "@/components/PageLoader";
import ScientificCalculator from "@/components/ScientificCalculator";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { buildQuestionAnnouncement } from "@/lib/exam-read-aloud";

const OPTION_LABELS = ["A", "B", "C", "D"] as const;

interface ExamQuestion {
  question_text: string;
  passage?: string | null;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
}

interface ExamData {
  id: string;
  title: string;
  instructions: string | null;
  duration_minutes: number | null;
  questions: ExamQuestion[];
  expires_at: string | null;
}

const isExamQuestion = (value: unknown): value is ExamQuestion => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const question = value as Record<string, unknown>;
  return ["question_text", "option_a", "option_b", "option_c", "option_d"]
    .every((key) => typeof question[key] === "string") &&
    (question.passage === undefined || question.passage === null || typeof question.passage === "string");
};

const TakeExam = () => {
  const { code } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [exam, setExam] = useState<ExamData | null>(null);
  const [loading, setLoading] = useState(true);
  const [expired, setExpired] = useState(false);
  const [studentName, setStudentName] = useState("");
  const [started, setStarted] = useState(false);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [timeLeft, setTimeLeft] = useState(0);
  const [passageFontSize, setPassageFontSize] = useState(16);
  const [readAloudEnabled, setReadAloudEnabled] = useState(true);
  const [submitted, setSubmitted] = useState(false);
  const [score, setScore] = useState(0);
  const [review, setReview] = useState<Array<{ passage?: string | null; question_text: string; selected_answer: string | null; correct_answer: string }>>([]);
  const answersRef = useRef<Record<number, string>>({});
  const deadlineRef = useRef<number | null>(null);
  const submitRef = useRef<() => Promise<void>>(async () => {});
  const submittedRef = useRef(false);
  const lastSpokenQuestionKeyRef = useRef<string | null>(null);
  answersRef.current = answers;
  const currentQuestion = exam?.questions[currentIdx];
  const questionAnnouncement = useMemo(() => {
    if (!currentQuestion) return "";
    return buildQuestionAnnouncement({
      question_text: currentQuestion.question_text,
      passage: currentQuestion.passage,
      options: [
        { label: "A", text: currentQuestion.option_a },
        { label: "B", text: currentQuestion.option_b },
        { label: "C", text: currentQuestion.option_c },
        { label: "D", text: currentQuestion.option_d },
      ],
    }, currentIdx + 1);
  }, [currentIdx, currentQuestion]);

  const stopSpeechPlayback = useCallback(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }, []);

  const speakText = useCallback((text: string) => {
    if (
      !text ||
      typeof window === "undefined" ||
      !("speechSynthesis" in window) ||
      typeof SpeechSynthesisUtterance === "undefined"
    ) return;

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 0.95;
    window.speechSynthesis.speak(utterance);
  }, []);

  const primeSpeechSynthesis = () => {
    if (
      typeof window === "undefined" ||
      !("speechSynthesis" in window) ||
      typeof SpeechSynthesisUtterance === "undefined"
    ) return;

    window.speechSynthesis.cancel();
    window.speechSynthesis.resume();
    const primer = new SpeechSynthesisUtterance(" ");
    primer.volume = 0;
    window.speechSynthesis.speak(primer);
  };

  const toggleReadAloud = () => {
    if (
      typeof window === "undefined" ||
      !("speechSynthesis" in window) ||
      typeof SpeechSynthesisUtterance === "undefined"
    ) {
      toast({ title: "Read aloud unavailable", description: "This browser does not support speech playback." });
      return;
    }

    if (readAloudEnabled) {
      stopSpeechPlayback();
    } else {
      lastSpokenQuestionKeyRef.current = null;
    }
    setReadAloudEnabled((enabled) => !enabled);
  };

  const startExam = () => {
    if (!exam) return;
    deadlineRef.current = Date.now() + (exam.duration_minutes || 60) * 60 * 1000;
    setTimeLeft((exam.duration_minutes || 60) * 60);
    if (readAloudEnabled) primeSpeechSynthesis();
    setStarted(true);
  };

  const navigateToQuestion = (index: number) => {
    stopSpeechPlayback();
    setCurrentIdx(index);
  };

  const selectAnswer = (label: string) => {
    if (readAloudEnabled) stopSpeechPlayback();
    const nextAnswers = { ...answersRef.current, [currentIdx]: label };
    answersRef.current = nextAnswers;
    setAnswers(nextAnswers);
  };

  useEffect(() => {
    if (!started || !readAloudEnabled || submitted || !questionAnnouncement) return;

    const questionKey = `${currentIdx}:${questionAnnouncement}`;
    if (lastSpokenQuestionKeyRef.current === questionKey) return;

    stopSpeechPlayback();
    lastSpokenQuestionKeyRef.current = questionKey;
    speakText(questionAnnouncement);
  }, [currentIdx, questionAnnouncement, readAloudEnabled, speakText, started, stopSpeechPlayback, submitted]);

  useEffect(() => () => stopSpeechPlayback(), [stopSpeechPlayback]);

  useEffect(() => {
    const load = async () => {
      if (!code) return;
      const { data: response, error } = await supabase.functions.invoke("custom-exam", { body: { action: "get", code } });
      const data = response?.exam;
      if (error || !response?.ok || !data) { setLoading(false); return; }
      if (!Array.isArray(data.questions) || !data.questions.every(isExamQuestion)) {
        toast({ title: "Unable to load exam", description: "This exam contains invalid question data.", variant: "destructive" });
        setLoading(false);
        return;
      }
      
      // Check expiry
      if (data.expires_at && new Date(data.expires_at) < new Date()) {
        setExpired(true);
        setLoading(false);
        return;
      }
      
      setExam({
        id: data.id,
        title: data.title,
        instructions: data.instructions,
        duration_minutes: data.duration_minutes,
        questions: data.questions,
        expires_at: data.expires_at,
      });
      setTimeLeft((data.duration_minutes || 60) * 60);
      setLoading(false);
    };
    load();
  }, [code, toast]);

  // Use an absolute deadline so background-tab throttling cannot extend the exam.
  useEffect(() => {
    if (!started || submitted || !deadlineRef.current) return;

    let interval: ReturnType<typeof window.setInterval> | null = null;
    const updateCountdown = () => {
      const deadline = deadlineRef.current;
      if (!deadline) return;
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setTimeLeft(remaining);
      if (remaining <= 0) {
        if (interval !== null) window.clearInterval(interval);
        void submitRef.current();
      }
    };

    updateCountdown();
    interval = window.setInterval(updateCountdown, 250);
    window.addEventListener("focus", updateCountdown);
    document.addEventListener("visibilitychange", updateCountdown);

    return () => {
      if (interval !== null) window.clearInterval(interval);
      window.removeEventListener("focus", updateCountdown);
      document.removeEventListener("visibilitychange", updateCountdown);
    };
  }, [started, submitted, exam?.id]);

  const handleSubmit = async () => {
    if (!exam || submittedRef.current) return;
    stopSpeechPlayback();
    submittedRef.current = true;
    const finalAnswers = answersRef.current;
    const { data, error } = await supabase.functions.invoke("custom-exam", {
      body: { action: "submit", code, studentName, answers: finalAnswers },
    });
    if (error || !data?.ok) {
      submittedRef.current = false;
      toast({ title: "Submission failed", description: data?.message || error?.message || "Please try again.", variant: "destructive" });
      return;
    }
    setScore(Number(data.score) || 0);
    setReview(Array.isArray(data.review) ? data.review : []);
    setSubmitted(true);
  };
  submitRef.current = handleSubmit;

  const formatTime = (s: number) => `${Math.floor(s / 60).toString().padStart(2, "0")}:${(s % 60).toString().padStart(2, "0")}`;

  if (loading) return <PageLoader />;

  if (expired) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center px-4">
        <div className="text-center space-y-4">
          <Clock className="h-12 w-12 mx-auto text-muted-foreground" />
          <h2 className="text-xl font-bold">Exam Link Expired</h2>
          <p className="text-sm text-muted-foreground">This exam link has expired and is no longer available.</p>
          <Button onClick={() => navigate("/")}>Go Home</Button>
        </div>
      </div>
    );
  }

  if (!exam) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center px-4">
        <div className="text-center space-y-4">
          <h2 className="text-xl font-bold">Exam Not Found</h2>
          <p className="text-sm text-muted-foreground">This exam link is invalid.</p>
          <Button onClick={() => navigate("/")}>Go Home</Button>
        </div>
      </div>
    );
  }

  // Results view
  if (submitted) {
    const pct = exam.questions.length > 0 ? Math.round((score / exam.questions.length) * 100) : 0;
    return (
      <div className="min-h-screen bg-background flex items-center justify-center px-4">
        <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="max-w-md w-full text-center space-y-5">
          <div className={`h-20 w-20 rounded-full flex items-center justify-center mx-auto ${pct >= 50 ? "bg-[hsl(var(--success))]/10" : "bg-destructive/10"}`}>
            {pct >= 50 ? <CheckCircle2 className="h-10 w-10 text-[hsl(var(--success))]" /> : <XCircle className="h-10 w-10 text-destructive" />}
          </div>
          <h2 className="text-2xl font-bold">{pct}%</h2>
          <p className="text-sm text-muted-foreground">{studentName}, you scored {score}/{exam.questions.length}</p>
          <p className="font-bold">{pct >= 70 ? "Excellent! 🎉" : pct >= 50 ? "Good job! 👍" : "Keep studying! 💪"}</p>
          
          {/* Review answers */}
          <div className="text-left space-y-2 max-h-60 overflow-y-auto">
            {review.map((q, i) => {
              const isCorrect = q.selected_answer === q.correct_answer;
              return (
                <div key={i} className={`p-2.5 rounded-lg border text-sm ${isCorrect ? "bg-[hsl(var(--success))]/5 border-[hsl(var(--success))]/20" : "bg-destructive/5 border-destructive/20"}`}>
                  {q.passage?.trim() && (
                    <div className="mb-2 rounded-lg bg-muted/60 p-3">
                      <div className="mb-1 flex items-center justify-between gap-2"><p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">English Comprehension Passage</p><div className="flex shrink-0 items-center gap-1" aria-label="Passage text size controls"><button type="button" onClick={() => setPassageFontSize((size) => Math.max(14, size - 1))} disabled={passageFontSize <= 14} aria-label="Decrease passage text size" className="h-7 min-w-7 rounded-md border border-border px-1.5 text-[10px] font-semibold disabled:opacity-40">A−</button><button type="button" onClick={() => setPassageFontSize((size) => Math.min(22, size + 1))} disabled={passageFontSize >= 22} aria-label="Increase passage text size" className="h-7 min-w-7 rounded-md border border-border px-1.5 text-[10px] font-semibold disabled:opacity-40">A+</button></div></div>
                      <p className="max-h-40 overflow-y-auto whitespace-pre-wrap leading-6" style={{ fontSize: `${passageFontSize}px` }}>{q.passage}</p>
                    </div>
                  )}
                  <p className="font-medium">{i + 1}. {q.question_text}</p>
                  <p className={isCorrect ? "text-[hsl(var(--success))]" : "text-destructive"}>
                    {isCorrect ? "✓ Correct" : `✗ Your answer: ${q.selected_answer || "—"} · Correct: ${q.correct_answer}`}
                  </p>
                </div>
              );
            })}
          </div>

          {/* Signup CTA for guests */}
          <Card className="border-primary/30 bg-primary/5 text-left">
            <CardContent className="p-4 space-y-3">
              <div className="flex items-center gap-2">
                <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                  <Zap className="h-4 w-4 text-primary" />
                </div>
                <div>
                  <p className="text-sm font-bold">Enjoy more with ROCKCBT!</p>
                  <p className="text-xs text-muted-foreground">Create a free account to unlock powerful features</p>
                </div>
              </div>
              <ul className="space-y-1.5 text-xs text-muted-foreground">
                <li className="flex items-center gap-1.5"><CheckCircle2 className="h-3 w-3 text-primary shrink-0" /> Practice 25,000+ real JAMB, WAEC & NECO questions</li>
                <li className="flex items-center gap-1.5"><CheckCircle2 className="h-3 w-3 text-primary shrink-0" /> Get instant AI Tutor explanations 24/7</li>
                <li className="flex items-center gap-1.5"><CheckCircle2 className="h-3 w-3 text-primary shrink-0" /> Track your progress & compete with friends</li>
              </ul>
              <Button className="w-full h-10 text-sm gap-1.5" onClick={() => navigate("/auth")}>
                Create Free Account <ArrowRight className="h-4 w-4" />
              </Button>
            </CardContent>
          </Card>

          <Button variant="outline" size="sm" onClick={() => navigate("/")}>Back to Home</Button>
        </motion.div>
      </div>
    );
  }

  // Start screen
  if (!started) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center px-4">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="max-w-md w-full space-y-5">
          <h1 className="text-xl font-bold text-center">{exam.title}</h1>
          {exam.instructions && <p className="text-sm text-muted-foreground text-center">{exam.instructions}</p>}
          <Card className="border-border/50">
            <CardContent className="p-4 space-y-1 text-sm">
              <p>📝 {exam.questions.length} questions</p>
              <p>⏱ {exam.duration_minutes} minutes</p>
            </CardContent>
          </Card>
          <div className="space-y-2">
            <Input value={studentName} onChange={(e) => setStudentName(e.target.value)} placeholder="Enter your name" className="h-11 text-center" />
          </div>
          <Button className="w-full h-11" onClick={startExam} disabled={!studentName.trim()}>
            Start Exam
          </Button>
        </motion.div>
      </div>
    );
  }

  // Exam view
  const q = exam.questions[currentIdx];

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <header className="border-b border-border bg-card/80 backdrop-blur-sm sticky top-0 z-10">
        <div className="max-w-3xl mx-auto px-4 py-2 flex items-center justify-between">
          <span className="min-w-0 flex-1 truncate text-xs font-semibold">{exam.title}</span>
          <div className="flex shrink-0 items-center gap-2">
          <Button
            type="button"
            variant={readAloudEnabled ? "default" : "outline"}
            size="icon"
            className="h-9 w-9 rounded-xl shrink-0"
            onClick={toggleReadAloud}
            aria-label={readAloudEnabled ? "Turn read aloud off" : "Turn read aloud on"}
            aria-pressed={readAloudEnabled}
            title={readAloudEnabled ? "Turn read aloud off" : "Turn read aloud on"}
          >
            {readAloudEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </Button>
          <ScientificCalculator />
          <div className={cn("flex items-center gap-1 text-xs font-mono", timeLeft < 300 && "text-destructive")}>
            <Clock className="h-3.5 w-3.5" />
            {formatTime(timeLeft)}
          </div>
          </div>
        </div>
        <Progress value={((currentIdx + 1) / exam.questions.length) * 100} className="h-0.5" />
      </header>

      <main className="flex-1 max-w-3xl mx-auto px-4 py-5 w-full">
        <p className="text-xs text-muted-foreground mb-2">Question {currentIdx + 1} of {exam.questions.length}</p>
        {q.passage?.trim() && (
          <Card className="mb-5 border-border/60">
            <CardContent className="p-4 sm:p-5">
              <div className="mb-3 flex items-center justify-between gap-3">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">English Comprehension Passage</p>
                <div className="flex shrink-0 items-center gap-1" aria-label="Passage text size controls">
                  <button type="button" onClick={() => setPassageFontSize((size) => Math.max(14, size - 1))} disabled={passageFontSize <= 14} aria-label="Decrease passage text size" className="h-8 min-w-8 rounded-lg border border-border px-2 text-xs font-semibold disabled:opacity-40">A−</button>
                  <button type="button" onClick={() => setPassageFontSize((size) => Math.min(22, size + 1))} disabled={passageFontSize >= 22} aria-label="Increase passage text size" className="h-8 min-w-8 rounded-lg border border-border px-2 text-xs font-semibold disabled:opacity-40">A+</button>
                </div>
              </div>
              <div className="max-h-[55vh] sm:max-h-[60vh] lg:max-h-[calc(100dvh-17rem)] overflow-y-auto overscroll-contain pr-1">
                <p className="whitespace-pre-wrap leading-7" style={{ fontSize: `${passageFontSize}px` }}>{q.passage}</p>
              </div>
            </CardContent>
          </Card>
        )}
        <p className="text-base font-semibold leading-7 mb-4">{q.question_text}</p>

        <div className="space-y-2">
          {OPTION_LABELS.map(label => {
            const optionText = q[`option_${label.toLowerCase()}` as keyof ExamQuestion];
            const selected = answers[currentIdx] === label;
            return (
              <button
                key={label}
                onClick={() => selectAnswer(label)}
                aria-label={`Option ${label}: ${optionText}`}
                className={cn(
                  "w-full text-left p-3 rounded-xl border text-base transition-all flex items-center gap-3",
                  selected ? "border-primary bg-primary/5 font-medium" : "border-border/50 hover:border-primary/30"
                )}
              >
                <span className={cn("h-7 w-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0", selected ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground")}>
                  {label}
                </span>
                {optionText}
              </button>
            );
          })}
        </div>
      </main>

      <footer className="border-t border-border bg-card/80 p-4">
        <div className="max-w-3xl mx-auto flex flex-wrap justify-between gap-3">
          <Button variant="outline" className="min-h-11 min-w-24 rounded-xl" disabled={currentIdx === 0} onClick={() => navigateToQuestion(currentIdx - 1)}>
            <ArrowLeft className="h-4 w-4 mr-1" /> Prev
          </Button>
          {currentIdx < exam.questions.length - 1 ? (
            <Button className="min-h-11 min-w-24 rounded-xl" onClick={() => navigateToQuestion(currentIdx + 1)}>
              Next <ArrowRight className="h-4 w-4 ml-1" />
            </Button>
          ) : (
            <Button onClick={handleSubmit} className="min-h-11 min-w-24 rounded-xl gap-1">
              <Send className="h-4 w-4" /> Submit
            </Button>
          )}
        </div>
      </footer>
    </div>
  );
};

export default TakeExam;
