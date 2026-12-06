import { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { useNavigate, useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import DesktopHeader from "@/components/DesktopHeader";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ArrowLeft, CheckCircle2, Clock3, Flag, Loader2, Send, AlertTriangle } from "lucide-react";
import ExamSubmitOverlay from "@/components/ExamSubmitOverlay";
import "./Exam.css";
import CBTExamWorkspace from "@/components/CBTExamWorkspace";
import { useToast } from "@/hooks/use-toast";

type AssignmentQuestion = {
  question_text: string;
  topic?: string | null;
  passage?: string | null;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  option_e?: string | null;
  diagram_url?: string | null;
};

type AssignmentRoom = {
  id: string;
  title: string;
  subject: string;
  room_code: string;
  status: string;
  duration_seconds: number;
  assignment_deadline: string;
  num_questions: number;
  questions: AssignmentQuestion[];
};

type AssignmentAttempt = {
  id: string;
  status: string;
  started_at: string | null;
  deadline_at: string | null;
  duration_seconds: number;
  score?: number;
  total_questions: number;
};

const AssignedQuizTake = () => {
  const { roomCode } = useParams<{ roomCode: string }>();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [room, setRoom] = useState<AssignmentRoom | null>(null);
  const [attempt, setAttempt] = useState<AssignmentAttempt | null>(null);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [flagged, setFlagged] = useState<Record<number, boolean>>({});
  const [questionIndex, setQuestionIndex] = useState(0);
  const [positionSaving, setPositionSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [finalizing, setFinalizing] = useState(false);
  const [result, setResult] = useState<{ score: number; total: number; status: string } | null>(null);
  const [now, setNow] = useState(Date.now());
  const finalized = useRef(false);
  const [showConfirmSubmit, setShowConfirmSubmit] = useState(false);
  const [passageFontSize, setPassageFontSize] = useState(16);
  const oneMinuteWarningShown = useRef(false);

  const load = useCallback(async () => {
    if (!roomCode) return;
    const { data, error } = await supabase.functions.invoke("assigned-quiz", {
      body: { action: "get", room_code: roomCode },
    });
    if (error) {
      let message = error.message;
      try {
        const payload = await error.context?.json();
        if (typeof payload?.error === "string") message = payload.error;
      } catch { /* use SDK message */ }
      throw new Error(message);
    }
    if (data?.error) throw new Error(data.error);
    setRoom(data.room as AssignmentRoom);
    setAttempt(data.attempt as AssignmentAttempt | null);
    setQuestionIndex(Math.max(0, Math.min(Number(data.attempt?.current_question_index ?? 0), Math.max(0, (data.room?.num_questions ?? 1) - 1))));
    const restored: Record<number, string> = {};
    const restoredFlags: Record<number, boolean> = {};
    for (const answer of data.answers ?? []) {
      if (answer.selected_option) restored[answer.question_index] = answer.selected_option;
      if (answer.is_flagged) restoredFlags[answer.question_index] = true;
    }
    setAnswers(restored);
    setFlagged(restoredFlags);
    if (data.attempt?.status === "submitted" || data.attempt?.status === "expired") {
      setResult({
        score: Number(data.attempt.score ?? 0),
        total: Number(data.attempt.total_questions ?? data.room.num_questions),
        status: data.attempt.status,
      });
    }
    setLoading(false);
  }, [roomCode]);

  useEffect(() => {
    load().catch(error => {
      toast({ title: "Unable to open assignment", description: error instanceof Error ? error.message : "Please try again.", variant: "destructive" });
      setLoading(false);
    });
  }, [load, toast]);

  useEffect(() => {
    if (!attempt?.deadline_at || result) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [attempt?.deadline_at, result]);

  const secondsLeft = attempt?.deadline_at
    ? Math.max(0, Math.ceil((new Date(attempt.deadline_at).getTime() - now) / 1000))
    : 0;

  const finalize = useCallback(async (automatic = false) => {
    if (!attempt || finalized.current || finalizing) return;
    finalized.current = true;
    setFinalizing(true);
    try {
      const { data, error } = await supabase.functions.invoke("assigned-quiz", {
        body: { action: "finalize", attempt_id: attempt.id },
      });
      if (error) {
        finalized.current = false;
        throw new Error(error.message);
      }
      if (data?.error) {
        finalized.current = false;
        throw new Error(data.error);
      }
      const score = Number(data?.result?.score ?? 0);
      const total = Number(data?.result?.total_questions ?? attempt.total_questions);
      setResult({ score, total, status: data?.result?.status ?? "submitted" });
      setAttempt(current => current ? { ...current, status: data?.result?.status ?? "submitted", score } : current);
      if (automatic) toast({ title: "Time is up", description: "Your assignment has been submitted automatically." });
    } catch (error) {
      toast({ title: "Submission failed", description: error instanceof Error ? error.message : "Please retry.", variant: "destructive" });
    } finally {
      setFinalizing(false);
    }
  }, [attempt, finalizing, toast]);

  useEffect(() => {
    if (attempt?.status === "in_progress" && secondsLeft <= 60 && secondsLeft > 0 && !oneMinuteWarningShown.current) {
      oneMinuteWarningShown.current = true;
      toast({ title: "One minute remaining", description: "Review your answers and submit before time runs out." });
    }
  }, [attempt?.status, secondsLeft, toast]);

  useEffect(() => {
    if (attempt?.status === "in_progress" && secondsLeft === 0 && !result) {
      void finalize(true);
    }
  }, [attempt?.status, secondsLeft, result, finalize]);

  const start = async () => {
    if (!room) return;
    setStarting(true);
    try {
      const { data, error } = await supabase.functions.invoke("assigned-quiz", {
        body: { action: "start", room_id: room.id },
      });
      if (error) throw new Error(error.message);
      if (data?.error) throw new Error(data.error);
      await load();
      toast({ title: "Your exam has started", description: "Your personal countdown is now running." });
    } catch (error) {
      toast({ title: "Could not start assignment", description: error instanceof Error ? error.message : "Please try again.", variant: "destructive" });
    } finally {
      setStarting(false);
    }
  };

  const choose = async (option: string) => {
    if (!attempt || !room || saving || result || secondsLeft <= 0) return;
    const previousAnswer = answers[questionIndex];
    setAnswers(current => ({ ...current, [questionIndex]: option }));
    setSaving(true);
    try {
      const { data, error } = await supabase.functions.invoke("assigned-quiz", {
        body: {
          action: "save",
          attempt_id: attempt.id,
          question_index: questionIndex,
          selected_option: option,
          is_flagged: flagged[questionIndex] === true,
        },
      });
      if (error) throw new Error(error.message);
      if (data?.error) throw new Error(data.error);
      if (data?.result?.status === "expired") {
        setAttempt(current => current ? { ...current, status: "expired" } : current);
        void finalize(true);
      }
    } catch (error) {
      // The server may reach the deadline just before the local countdown.
      // A 409 means the attempt must be finalized now so saved answers are scored.
      const responseStatus = (error as { context?: Response })?.context?.status;
      if (responseStatus === 409) {
        void finalize(true);
      } else {
        setAnswers(current => {
          const next = { ...current };
          if (previousAnswer) next[questionIndex] = previousAnswer;
          else delete next[questionIndex];
          return next;
        });
        toast({ title: "Answer could not be saved", description: error instanceof Error ? error.message : "Try again.", variant: "destructive" });
      }
    } finally {
      setSaving(false);
    }
  };

  const toggleFlag = async () => {
    if (!attempt || !room || saving || finalizing || secondsLeft <= 0) return;
    const next = !flagged[questionIndex];
    setFlagged(current => ({ ...current, [questionIndex]: next }));
    try {
      const { data, error } = await supabase.functions.invoke("assigned-quiz", {
        body: { action: "save", attempt_id: attempt.id, question_index: questionIndex, selected_option: answers[questionIndex] ?? null, is_flagged: next },
      });
      if (error) throw new Error(error.message);
      if (data?.error) throw new Error(data.error);
    } catch (error) {
      setFlagged(current => ({ ...current, [questionIndex]: !next }));
      toast({ title: "Could not save question flag", description: error instanceof Error ? error.message : "Please try again.", variant: "destructive" });
    }
  };

  const goToQuestion = async (nextIndex: number) => {
    if (!attempt || !room || positionSaving || saving || nextIndex < 0 || nextIndex >= room.questions.length) return;
    setPositionSaving(true);
    try {
      const { data, error } = await supabase.functions.invoke("assigned-quiz", {
        body: { action: "position", attempt_id: attempt.id, question_index: nextIndex },
      });
      if (error) throw new Error(error.message);
      if (data?.error) throw new Error(data.error);
      setQuestionIndex(nextIndex);
    } catch (error) {
      toast({ title: "Could not save question position", description: error instanceof Error ? error.message : "Please try again.", variant: "destructive" });
    } finally {
      setPositionSaving(false);
    }
  };

  const question = room?.questions?.[questionIndex];
  const options = question ? [
    ["A", question.option_a], ["B", question.option_b], ["C", question.option_c],
    ["D", question.option_d], ...(question.option_e ? [["E", question.option_e] as [string, string]] : []),
  ] as [string, string][] : [];

  if (loading) return <div className="min-h-screen bg-background"><DesktopHeader profileName={null} isPro={false} /><div className="flex min-h-[60vh] items-center justify-center"><Loader2 className="h-7 w-7 animate-spin text-primary" /></div></div>;

  if (!room) return <div className="min-h-screen bg-background"><DesktopHeader profileName={null} isPro={false} /><main className="mx-auto max-w-xl space-y-4 p-5"><Alert variant="destructive"><AlertDescription>Assignment could not be loaded. If this exam is restricted to a class, join that class using the invitation code first.</AlertDescription></Alert><Button className="w-full" onClick={() => navigate("/assigned-quiz")}>Open class access</Button></main></div>;

  return (
    <>
      {finalizing && <ExamSubmitOverlay isComplete={Boolean(result)} />}
    <div className="exam-page min-h-screen bg-background">
      <DesktopHeader profileName={null} isPro={false} />
      <main className="assigned-take-main mx-auto w-full max-w-[1440px] space-y-5 px-4 pb-24 pt-6 sm:px-6 lg:px-8">
        <Button variant="ghost" className="-ml-3" onClick={() => navigate("/live-quiz")}><ArrowLeft className="mr-2 h-4 w-4" /> Back</Button>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-primary">Assigned exam · {room.subject}</p>
          <h1 className="mt-1 text-2xl font-extrabold">{room.title || "Assigned exam"}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{room.num_questions} questions · Deadline {new Date(room.assignment_deadline).toLocaleString()}</p>
        </div>

        {result ? (
          <Card className="rounded-2xl">
            <CardHeader className="text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-primary/10 text-primary"><CheckCircle2 className="h-7 w-7" /></div>
              <CardTitle>{result.status === "expired" ? "Attempt time expired" : "Exam submitted"}</CardTitle>
              <CardDescription>Your result has been recorded.</CardDescription>
            </CardHeader>
            <CardContent className="text-center">
              <p className="text-4xl font-black tabular-nums">{result.score} <span className="text-lg font-semibold text-muted-foreground">/ {result.total * 10}</span></p>
              <p className="mt-2 text-sm text-muted-foreground">Correct answers are kept private until the teacher releases feedback.</p>
              <Button className="mt-5 w-full" onClick={() => navigate("/live-quiz")}>Return to quizzes</Button>
            </CardContent>
          </Card>
        ) : !attempt ? (
          <Card className="rounded-2xl">
            <CardHeader><CardTitle>Ready when you are</CardTitle><CardDescription>Your timer starts only after you press Start exam.</CardDescription></CardHeader>
            <CardContent className="space-y-4">
              <Alert><AlertDescription>You have {Math.floor(room.duration_seconds / 60)} minutes for this attempt. You can start only once. If you refresh, your timer, saved answers, and current question will be restored.</AlertDescription></Alert>
              <Button className="h-12 w-full" onClick={start} disabled={starting}>
                {starting ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Starting...</> : "Start exam"}
              </Button>
            </CardContent>
          </Card>
        ) : attempt.status !== "in_progress" ? (
          <Alert><AlertDescription>This attempt is {attempt.status}. Your teacher can review your submission.</AlertDescription></Alert>
        ) : (
          <>
            <Card className="assigned-exam-statusbar rounded-2xl">
              <CardContent className="flex items-center justify-between gap-3 p-3">
                <div><p className="text-xs text-muted-foreground">Time remaining</p><p className="flex items-center gap-2 text-xl font-bold tabular-nums"><Clock3 className="h-5 w-5 text-primary" /> {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, "0")}</p></div>
                <div className="text-right"><p className="text-xs text-muted-foreground">Question</p><p className="text-lg font-bold">{questionIndex + 1} / {room.questions.length}</p></div>
              </CardContent>
              <Progress value={room.questions.length ? ((questionIndex + 1) / room.questions.length) * 100 : 0} className="h-1 rounded-none" />
            </Card>
            <CBTExamWorkspace className="assigned-exam-workspace">
            <Card className="assigned-question-navigator rounded-2xl">
              <CardContent className="space-y-3 p-4">
                <div className="flex items-center justify-between"><p className="text-sm font-semibold">Question navigator</p><p className="text-xs text-muted-foreground">{Object.keys(answers).length} answered · {Object.values(flagged).filter(Boolean).length} flagged</p></div>
                <div className="grid grid-cols-5 gap-2 sm:grid-cols-10">
                  {room.questions.map((_, index) => <button key={index} type="button" disabled={positionSaving || saving} onClick={() => void goToQuestion(index)} className={"relative h-10 rounded-lg border text-sm font-semibold " + (questionIndex === index ? "border-primary bg-primary text-primary-foreground" : answers[index] ? "border-primary/40 bg-primary/10 text-primary" : "border-border bg-background text-muted-foreground")}>{index + 1}{flagged[index] && <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-amber-500" />}</button>)}
                </div>
              </CardContent>
            </Card>
            {question && (
              <Card className={"exam-question-card rounded-2xl" + (question.passage ? " has-comprehension" : "")}>
                <CardHeader><div className="flex items-center justify-between gap-2"><CardDescription>{question.topic || room.subject}</CardDescription><Button type="button" size="sm" variant={flagged[questionIndex] ? "secondary" : "outline"} onClick={() => void toggleFlag()} disabled={saving || finalizing}><Flag className="mr-2 h-4 w-4" />{flagged[questionIndex] ? "Flagged" : "Flag question"}</Button></div><CardTitle className="text-base leading-relaxed">{questionIndex + 1}. {question.question_text}</CardTitle>{question.passage && <div className="exam-comprehension-panel rounded-xl bg-muted/50 p-3"><div className="mb-2 flex items-center justify-between gap-2"><span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Comprehension passage</span><span className="flex gap-1"><button type="button" onClick={() => setPassageFontSize(size => Math.max(14, size - 1))} disabled={passageFontSize <= 14} className="rounded border px-2 py-1 text-xs disabled:opacity-40" aria-label="Decrease passage text size">A−</button><button type="button" onClick={() => setPassageFontSize(size => Math.min(22, size + 1))} disabled={passageFontSize >= 22} className="rounded border px-2 py-1 text-xs disabled:opacity-40" aria-label="Increase passage text size">A+</button></span></div><p className="whitespace-pre-wrap leading-7" style={{ fontSize: passageFontSize }}>{question.passage}</p></div>}</CardHeader>
                {question.diagram_url && (
                  <div className="px-6">
                    <figure className="overflow-hidden rounded-2xl border border-border/60 bg-card p-2 sm:p-3">
                      <img
                        src={question.diagram_url}
                        alt={`Diagram for question ${questionIndex + 1}`}
                        className="mx-auto max-h-[50vh] w-full object-contain"
                        loading="lazy"
                      />
                    </figure>
                  </div>
                )}
                <CardContent className="space-y-3">
                  {options.map(([letter, value]) => (
                    <button key={letter} type="button" disabled={saving || finalizing} onClick={() => void choose(letter)}
                      className={`exam-answer-option flex min-h-12 w-full items-start gap-3 rounded-xl border p-3 text-left text-sm transition ${answers[questionIndex] === letter ? "border-primary bg-primary/10 ring-1 ring-primary" : "border-border hover:border-primary/50"}`}>
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-bold">{letter}</span><span className="pt-1">{value}</span>
                    </button>
                  ))}
                  <p className="text-xs text-muted-foreground">{saving ? "Saving answer..." : "Your selected answer is saved automatically. You can change it before submitting."}</p>
                </CardContent>
              </Card>
            )}
            </CBTExamWorkspace>
            <div className="assigned-exam-bottom-controls flex flex-wrap items-center gap-2">
              <Button variant="outline" className="h-11 flex-1 sm:flex-none" disabled={questionIndex === 0 || saving || positionSaving} onClick={() => void goToQuestion(questionIndex - 1)}><ArrowLeft className="mr-2 h-4 w-4" /> Previous</Button>
              {questionIndex < room.questions.length - 1 && (
                <Button className="h-11 flex-1 sm:flex-none" disabled={saving || positionSaving} onClick={() => void goToQuestion(questionIndex + 1)}>Next question</Button>
              )}
              <Button className="h-11 flex-1 bg-red-600 text-white hover:bg-red-700 sm:ml-auto sm:flex-none" disabled={saving || finalizing} onClick={() => setShowConfirmSubmit(true)}>{finalizing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />} Submit exam</Button>
            </div>
            <p className="text-center text-xs text-muted-foreground">{Object.keys(answers).length} of {room.questions.length} questions answered</p>
          </>
        )}
      </main>
      {showConfirmSubmit && attempt?.status === "in_progress" && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="assigned-submit-title">
          <motion.div initial={{ scale: 0.96, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 shadow-2xl">
            <div className="space-y-3 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary"><AlertTriangle className="h-5 w-5" /></div>
              <h2 id="assigned-submit-title" className="text-base font-bold">Submit Exam?</h2>
              <p className="text-sm text-muted-foreground">You have {Object.keys(answers).length} of {room.questions.length} questions answered. {room.questions.length - Object.keys(answers).length} remain unanswered. You cannot change your answers after submission.</p>
              <div className="flex gap-3 pt-2">
                <Button variant="outline" className="h-10 flex-1 rounded-xl" onClick={() => setShowConfirmSubmit(false)} disabled={finalizing}>Review answers</Button>
                <Button className="h-10 flex-1 rounded-xl" onClick={() => { setShowConfirmSubmit(false); void finalize(); }} disabled={finalizing || saving}>{finalizing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}Yes, Submit</Button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </div>
    </>
  );
};

export default AssignedQuizTake;
