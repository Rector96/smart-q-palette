import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ArrowLeft, Users, Plus, LogIn, Loader2, Copy, Share2, Crown, CheckCircle2, CreditCard, Shield, History } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { motion, useReducedMotion } from "framer-motion";
import { SUBJECTS } from "@/lib/subjects";
import { SDASHAPI_SUBJECTS } from "@/lib/sdashapi";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { StudyRoomBackground } from "@/components/StudyRoomScene";
import LiveQuizHostHistory, {
  type LiveQuizHostHistoryRoom,
} from "@/components/LiveQuizHostHistory";

import "./LiveQuiz.css";

import DesktopHeader from "@/components/DesktopHeader";

type QuizDifficulty = "easy" | "medium" | "hard" | "mixed";

type LiveQuizQuestionInput = {
  question_text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  option_e?: string;
  correct_answer: string;
  explanation?: string;
  exam_hint?: string;
  topic?: string;
};

const AI_LIVE_QUIZ_SUBJECTS = [...new Set([
  ...SUBJECTS.map((subject) => subject.name),
  ...SDASHAPI_SUBJECTS.map((subject) => subject.name),
])];

async function getFunctionErrorMessage(
  error: { message: string; context?: Response },
  fallback: string,
): Promise<string> {
  const context = error?.context;
  if (context && typeof context.json === "function") {
    try {
      const payload = await context.json();
      if (typeof payload?.error === "string" && payload.error.trim()) return payload.error;
    } catch {
      // Fall back to the SDK error when the response body is unavailable.
    }
  }
  return error.message || fallback;
}

const isQuizDifficulty = (value: string): value is QuizDifficulty =>
  value === "easy" || value === "medium" || value === "hard" || value === "mixed";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const requiredHistoryString = (value: unknown, field: string): string => {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`Quiz history returned an invalid ${field}.`);
  }
  return value;
};

const parseHostHistory = (value: unknown): LiveQuizHostHistoryRoom[] => {
  if (!Array.isArray(value)) throw new Error("Quiz history returned an invalid response.");

  return value.map((item) => {
    if (
      !isRecord(item) ||
      !Array.isArray(item.participants) ||
      (item.quiz_type !== "general" && item.quiz_type !== "examination") ||
      (typeof item.exam_year !== "number" && item.exam_year !== null) ||
      typeof item.num_questions !== "number" ||
      (item.ended_at !== null && typeof item.ended_at !== "string") ||
      (item.status !== undefined && !["waiting", "live", "paused", "ended"].includes(String(item.status))) ||
      (item.can_delete !== undefined && typeof item.can_delete !== "boolean") ||
      (item.participant_count !== undefined &&
        (typeof item.participant_count !== "number" || !Number.isInteger(item.participant_count) || item.participant_count < 0))
    ) {
      throw new Error("Quiz history returned incomplete session details.");
    }

    const participants = item.participants.map((participant) => {
      if (
        !isRecord(participant) ||
        typeof participant.score !== "number" ||
        typeof participant.user_id !== "string"
      ) {
        throw new Error("Quiz history returned invalid learner scores.");
      }
      return {
        user_id: participant.user_id,
        display_name: requiredHistoryString(participant.display_name, "learner name"),
        score: participant.score,
      };
    });

    return {
      id: requiredHistoryString(item.id, "session ID"),
      room_code: requiredHistoryString(item.room_code, "room code"),
      subject: requiredHistoryString(item.subject, "subject"),
      quiz_type: item.quiz_type,
      examination: typeof item.examination === "string" ? item.examination : null,
      exam_year: typeof item.exam_year === "number" ? item.exam_year : null,
      num_questions: item.num_questions,
      created_at: requiredHistoryString(item.created_at, "creation date"),
      ended_at: typeof item.ended_at === "string" ? item.ended_at : null,
      status: item.status === "waiting" || item.status === "live" || item.status === "paused"
        ? item.status
        : "ended",
      participant_count: typeof item.participant_count === "number"
        ? item.participant_count
        : participants.length,
      can_delete: item.can_delete === true,
      participants,
    };
  });
};

const LiveQuiz = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const shouldReduceMotion = useReducedMotion();

  const [view, setView] = useState<"menu" | "create" | "join" | "history">("menu");
  const [loading, setLoading] = useState(false);
  const [hostHistory, setHostHistory] = useState<LiveQuizHostHistoryRoom[]>([]);
  const [hostHistoryLoading, setHostHistoryLoading] = useState(false);
  const [hostHistoryError, setHostHistoryError] = useState("");
  const [deletingHostRoomId, setDeletingHostRoomId] = useState<string | null>(null);
  const [profile, setProfile] = useState<{ is_subscribed: boolean; free_live_quiz_used: number; full_name: string | null }>({ is_subscribed: false, free_live_quiz_used: 0, full_name: null });
  const [showPaywall, setShowPaywall] = useState(false);
  const [availableSubjects, setAvailableSubjects] = useState<string[] | null>(null);
  const [questionSource, setQuestionSource] = useState<"bank" | "ai">("bank");

  // Simplified examination quiz settings.
  const [subject, setSubject] = useState("");
  const [examination, setExamination] = useState<"JAMB" | "WAEC" | "NECO">("JAMB");
  const [examYear, setExamYear] = useState(String(new Date().getFullYear()));
  const [examYears] = useState(
    Array.from({ length: new Date().getFullYear() - 1999 }, (_, i) =>
      String(new Date().getFullYear() - i)
    )
  );
  const [numQuestions, setNumQuestions] = useState("10");
  const [durationMinutes, setDurationMinutes] = useState("30");
  const [hostParticipates, setHostParticipates] = useState(false);
  const [aiTopic, setAiTopic] = useState("");
  const [generatedQuestions, setGeneratedQuestions] = useState<LiveQuizQuestionInput[] | null>(null);
  const gameMode = "group";
  const questionBankSubjectUnavailable = questionSource === "bank" && (
    !subject ||
    (availableSubjects !== null && !availableSubjects.some(name =>
      name.trim().toLowerCase() === subject.trim().toLowerCase()
    ))
  );

  // Join form
  const [roomCode, setRoomCode] = useState("");

  useEffect(() => {
    if (!user) return;
    const fetch = async () => {
      const { data } = await supabase.from("profiles").select("is_subscribed, free_live_quiz_used, full_name").eq("user_id", user.id).single();
      if (data) setProfile(data);
    };
    fetch();
    const fetchAvailableSubjects = async () => {
      const { data, error } = await supabase.functions.invoke("live-quiz", {
        body: {
          action: "subjects",
          quiz_type: "examination",
          examination,
          exam_year: Number(examYear),
        },
      });
      if (error) {
        console.error("Unable to load Live Quiz subjects:", await getFunctionErrorMessage(error, "Subject list unavailable."));
        return;
      }
      if (Array.isArray(data?.subjects)) setAvailableSubjects(data.subjects);
    };
    fetchAvailableSubjects();
    }, [user, examination, examYear]);

  const checkAccess = (): boolean => {
    if (profile.is_subscribed) return true;
    if ((profile.free_live_quiz_used || 0) < 2) return true;
    setShowPaywall(true);
    return false;
  };

  const loadHostHistory = useCallback(async () => {
    if (!user) return;
    setHostHistoryLoading(true);
    setHostHistoryError("");
    try {
      const { data, error } = await supabase.functions.invoke("live-quiz", {
        body: { action: "host-history" },
      });
      if (error) throw new Error(await getFunctionErrorMessage(error, "Could not load your past quizzes."));
      if (data?.error) throw new Error(data.error);
      setHostHistory(parseHostHistory(data?.history));
    } catch (error) {
      setHostHistoryError(error instanceof Error ? error.message : "Could not load your past quizzes.");
    } finally {
      setHostHistoryLoading(false);
    }
  }, [user]);

  const deleteHostHistoryRoom = useCallback(async (roomId: string): Promise<boolean> => {
    if (!user || deletingHostRoomId) return false;
    setDeletingHostRoomId(roomId);
    try {
      const { data, error } = await supabase.functions.invoke("live-quiz", {
        body: { action: "delete-ended-room", room_id: roomId },
      });
      if (error) throw new Error(await getFunctionErrorMessage(error, "Could not delete the completed quiz."));
      if (data?.error) throw new Error(data.error);
      if (data?.deleted !== true) throw new Error("The server did not confirm quiz deletion.");
      toast({ title: "Quiz permanently deleted", description: "Its saved quiz data and reports were removed." });
      await loadHostHistory();
      return true;
    } catch (error) {
      toast({
        title: "Could not delete quiz",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "destructive",
      });
      return false;
    } finally {
      setDeletingHostRoomId(null);
    }
  }, [deletingHostRoomId, loadHostHistory, toast, user]);

  useEffect(() => {
    if (view === "history") void loadHostHistory();
  }, [loadHostHistory, view]);

  const handleCreate = async () => {
    if (!user || !subject) {
      toast({ title: "Please select a subject.", variant: "destructive" });
      return;
    }
    const questionCount = Number(numQuestions);
    const durationSeconds = Number(durationMinutes) * 60;
    if (!Number.isInteger(questionCount) || questionCount < 5 || questionCount > 50) {
      toast({ title: "Choose between 5 and 50 questions.", variant: "destructive" });
      return;
    }
    if (!Number.isInteger(durationSeconds) || durationSeconds < 60 || durationSeconds > 10800) {
      toast({ title: "Choose a total quiz duration between 1 and 180 minutes.", variant: "destructive" });
      return;
    }

    setLoading(true);
    try {
      let questions: LiveQuizQuestionInput[] | undefined;

      if (questionSource === "ai" && !generatedQuestions) {
        if (!aiTopic.trim()) {
          toast({ title: "Enter a topic for the AI questions.", variant: "destructive" });
          return;
        }
        const generated = await supabase.functions.invoke("live-quiz", {
          body: {
            action: "generate",
            subject,
            topic: aiTopic.trim(),
            num_questions: questionCount,
            difficulty: "mixed",
            quiz_type: "examination",
            examination,
            exam_year: Number(examYear),
          },
        });
        if (generated.error) {
          throw new Error(await getFunctionErrorMessage(generated.error, "AI question generation failed."));
        }
        if (generated.data?.error) throw new Error(generated.data.error);
        if (!Array.isArray(generated.data?.questions) || generated.data.questions.length !== questionCount) {
          throw new Error("AI could not generate the requested questions. Please try again.");
        }
        setGeneratedQuestions(generated.data.questions);
        toast({ title: "Questions generated", description: "Review the questions below, then create your quiz room." });
        return;
      }

      if (questionSource === "ai") questions = generatedQuestions ?? undefined;

      const { data, error } = await supabase.functions.invoke("live-quiz", {
        body: {
          action: "create",
          subject,
          num_questions: questionCount,
          duration_seconds: durationSeconds,
          game_mode: "group",
          quiz_type: "examination",
          examination,
          exam_year: Number(examYear),
          questions,
          host_participates: hostParticipates,
        },
      });

      if (error) throw new Error(await getFunctionErrorMessage(error, "We could not create the quiz room."));
      if (data?.error) {
        if (String(data.error).toLowerCase().includes("free live quiz")) setShowPaywall(true);
        throw new Error(data.error);
      }
      const code = data?.room?.room_code;
      if (!code) throw new Error("No room code was returned.");
      navigate(`/quiz-room/${code}`);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Please try again.";
      if (message.toLowerCase().includes("free live quiz")) {
        setShowPaywall(true);
      } else {
        toast({
          title: "Unable to create quiz",
          description: message,
          variant: "destructive",
        });
      }
    } finally {
      setLoading(false);
    }
  };

  const handleJoin = async () => {
    if (!user || !roomCode.trim()) return;
    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("live-quiz", {
        body: { action: "join", room_code: roomCode.trim().toUpperCase() },
      });
      if (error) throw error;
      if (data?.error) {
        if (String(data.error).toLowerCase().includes("free live quiz")) setShowPaywall(true);
        throw new Error(data.error);
      }
      const joinedCode = data?.room?.room_code || roomCode.trim().toUpperCase();
      navigate(`/quiz-room/${joinedCode}`);
    } catch (err: unknown) {
      toast({
        title: "Error joining room",
        description: err instanceof Error ? err.message : "Please check the code and try again.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const paywallBenefits = [
    "Unlimited live quiz sessions",
    "Unlimited practice exams",
    "AI Tutor & detailed analytics",
  ];

  return (
    <div className="relative isolate min-h-[100dvh] overflow-x-clip">
      <StudyRoomBackground />
      <DesktopHeader
        profileName={profile.full_name}
        isPro={profile.is_subscribed}
        mobileLeadingContent={
          <div className="flex min-w-0 items-center gap-2">
            <Button
              variant="ghost"
              size="icon"
              aria-label={view === "menu" ? "Back to dashboard" : "Back to Live Quiz"}
              className="h-10 w-10 shrink-0 rounded-full"
              onClick={() => view === "menu" ? navigate("/dashboard") : setView("menu")}
            >
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <span className="truncate text-sm font-bold">Live Quiz</span>
          </div>
        }
      />

      <main className="relative z-10 mx-auto flex w-full min-w-0 max-w-6xl flex-col items-center space-y-6 px-4 pb-8 pt-6 sm:px-6 sm:pb-10 sm:pt-8 md:px-8">
        {view === "menu" && (
          <motion.div initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: shouldReduceMotion ? 0 : 0.2 }} className="mx-auto grid w-full min-w-0 max-w-3xl grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5">
            <div className="col-span-full mb-2 space-y-3 rounded-3xl border border-primary/10 bg-gradient-to-br from-card via-card to-primary/[0.06] px-5 py-7 text-center shadow-sm sm:mb-3 sm:px-8 sm:py-9">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-gradient-to-br from-primary/20 to-primary/5 shadow-md shadow-primary/10 ring-1 ring-primary/15">
                <Users className="h-7 w-7 text-primary" />
              </div>
              <h2 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Play with friends</h2>
              <p className="mx-auto max-w-sm text-sm leading-6 text-muted-foreground">Challenge your friends, join a room and see who knows the most.</p>
            </div>

            <Card className="group cursor-pointer rounded-3xl border border-primary/10 bg-card shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/35 hover:shadow-lg hover:shadow-primary/10 active:scale-[0.99]" onClick={() => setView("create")}>
              <CardContent className="flex min-h-[120px] items-center gap-4 p-5 sm:p-6">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-primary/20 to-primary/5 ring-1 ring-primary/10 transition-transform group-hover:scale-105">
                  <Plus className="h-5 w-5 text-primary" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-base tracking-tight">Create a quiz</p>
                  <p className="mt-1 text-sm leading-5 text-muted-foreground">Choose a subject and invite your friends to play.</p>
                </div>
              </CardContent>
            </Card>

            <Card className="group cursor-pointer rounded-3xl border border-primary/10 bg-card shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/35 hover:shadow-lg hover:shadow-primary/10 active:scale-[0.99]" onClick={() => setView("join")}>
              <CardContent className="flex min-h-[120px] items-center gap-4 p-5 sm:p-6">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-secondary/30 to-primary/10 ring-1 ring-primary/10 transition-transform group-hover:scale-105">
                  <LogIn className="h-5 w-5 text-primary" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-base tracking-tight">Join with a code</p>
                  <p className="mt-1 text-sm leading-5 text-muted-foreground">Got an invite? Enter the quiz code to join.</p>
                </div>
              </CardContent>
            </Card>

            <Button
              type="button"
              variant="outline"
              onClick={() => setView("history")}
              className="col-span-full h-auto min-h-[84px] justify-start gap-4 whitespace-normal rounded-3xl border border-primary/10 bg-card p-5 text-left text-foreground shadow-sm hover:border-primary/35 hover:bg-card sm:p-6"
            >
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                <History aria-hidden="true" className="h-5 w-5" />
              </span>
              <span className="min-w-0">
                <span className="block font-bold text-base tracking-tight">Quiz history &amp; reports</span>
                <span className="mt-1 block text-sm font-normal leading-5 text-muted-foreground">
                  Review recent sessions, learner scores, and topic reports.
                </span>
              </span>
            </Button>
          </motion.div>
        )}

        {view === "create" && (
          <motion.div initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: shouldReduceMotion ? 0 : 0.2 }} className="mx-auto grid w-full min-w-0 max-w-5xl grid-cols-1 gap-5 lg:grid-cols-2">
            <div className="lg:col-span-2">
              <h2 className="text-xl font-extrabold">Create a Group Quiz</h2>
              <p className="mt-1 text-sm text-muted-foreground">Choose your examination and questions, then create a room to share.</p>
            </div>

            <section className="grid min-w-0 grid-cols-1 gap-4 rounded-2xl border bg-card p-3 sm:grid-cols-2 sm:gap-5 sm:p-5 lg:col-span-2">
              <div className="min-w-0 space-y-2">
                <Label>Examination</Label>
                <Select value={examination} onValueChange={(v) => {
                  if (["JAMB", "WAEC", "NECO"].includes(v)) {
                    setExamination(v as "JAMB" | "WAEC" | "NECO");
                    setSubject("");
                  }
                }}>
                  <SelectTrigger className="h-12 rounded-xl"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="JAMB">JAMB</SelectItem>
                    <SelectItem value="WAEC">WAEC</SelectItem>
                    <SelectItem value="NECO">NECO</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="min-w-0 space-y-2">
                <Label>Exam year</Label>
                <Select value={examYear} onValueChange={(v) => {
                  setExamYear(v);
                  setSubject("");
                }}>
                  <SelectTrigger className="h-12 rounded-xl"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {examYears.map(year => <SelectItem key={year} value={year}>{year}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>

              <div className="min-w-0 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Label>Subject</Label>
                  {questionSource === "ai" && !subject && <span className="text-xs text-muted-foreground">Required for AI</span>}
                </div>
                <Select value={subject} onValueChange={setSubject}>
                  <SelectTrigger className="h-12 rounded-xl"><SelectValue placeholder="Select subject" /></SelectTrigger>
                  <SelectContent>
                    {questionSource === "ai"
                      ? AI_LIVE_QUIZ_SUBJECTS.map(name => <SelectItem key={name} value={name}>{name}</SelectItem>)
                      : SUBJECTS.filter(s =>
                          availableSubjects === null ||
                          availableSubjects.some(name =>
                            name.trim().toLowerCase() === s.name.trim().toLowerCase() ||
                            name.trim().toLowerCase() === s.id.replace(/_/g, " ").toLowerCase()
                          )
                        ).map(s => <SelectItem key={s.id} value={s.name}>{s.name}</SelectItem>)}
                  </SelectContent>
                </Select>
                {questionSource === "ai" && !subject && (
                  <p className="text-sm text-muted-foreground">Select a subject before generating. Your questions will appear below for review before you create the room.</p>
                )}
                {questionSource === "bank" && availableSubjects !== null && availableSubjects.length === 0 && (
                  <p className="break-words text-sm text-destructive">No published questions are available for this examination, year and subject. Choose AI generation instead.</p>
                )}
              </div>

              <div className="min-w-0 space-y-2">
                <Label>Question source</Label>
                <div className="grid grid-cols-2 gap-2">
                  <Button type="button" variant={questionSource === "bank" ? "default" : "outline"} className="h-11 min-w-0 rounded-xl px-2 text-xs sm:text-sm" onClick={() => {
                    setQuestionSource("bank");
                    setGeneratedQuestions(null);
                    if (!SUBJECTS.some(s => s.name.trim().toLowerCase() === subject.trim().toLowerCase())) setSubject("");
                  }}>Question Bank</Button>
                  <Button type="button" variant={questionSource === "ai" ? "default" : "outline"} className="h-11 min-w-0 rounded-xl px-2 text-xs sm:text-sm" onClick={() => { setQuestionSource("ai"); setGeneratedQuestions(null); }}>Generate with AI</Button>
                </div>
                {questionSource === "ai" && <div className="space-y-2">
                  <Label htmlFor="quiz-ai-topic">What topic should the questions cover?</Label>
                  <Textarea id="quiz-ai-topic" value={aiTopic} onChange={e => { setAiTopic(e.target.value); setGeneratedQuestions(null); }} placeholder="e.g. Cell structure, photosynthesis and transport in plants" rows={3} className="rounded-xl resize-y" />
                  <p className="text-sm text-muted-foreground">AI will create questions specifically about this topic for your selected examination and subject.</p>
                </div>}
              </div>

              <div className="grid min-w-0 grid-cols-1 gap-3 sm:col-span-2 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label>Number of questions</Label>
                  <Input type="number" min={5} max={50} value={numQuestions} onChange={e => { setNumQuestions(e.target.value); setGeneratedQuestions(null); }} className="h-12 rounded-xl" />
                </div>

                <div className="space-y-2">
                  <Label>Total quiz duration (minutes)</Label>
                  <Input type="number" min={1} max={180} step={1} inputMode="numeric" placeholder="e.g. 30" value={durationMinutes} onChange={e => setDurationMinutes(e.target.value)} className="h-12 rounded-xl" />
                  <p className="text-sm text-muted-foreground">One shared countdown for the entire quiz (1–180 minutes).</p>
                </div>
              </div>
<div className="space-y-3 sm:col-span-2">
  <Label>Host participation</Label>
  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
    <Button
      type="button"
      variant={hostParticipates ? "default" : "outline"}
      onClick={() => setHostParticipates(true)}
      className="h-auto min-h-16 flex-col items-start whitespace-normal p-3 text-left"
    >
      <span className="font-semibold">Play and host</span>
      <span className="text-xs font-normal opacity-80">
        Answer questions and appear on the leaderboard.
      </span>
    </Button>

    <Button
      type="button"
      variant={!hostParticipates ? "default" : "outline"}
      onClick={() => setHostParticipates(false)}
      className="h-auto min-h-16 flex-col items-start whitespace-normal p-3 text-left"
    >
      <span className="font-semibold">Host only</span>
      <span className="text-xs font-normal opacity-80">
        Manage the room and monitor standings without answering.
      </span>
    </Button>
  </div>
</div>
              {generatedQuestions && questionSource === "ai" && <div className="min-w-0 space-y-3 rounded-xl border bg-muted/30 p-3 sm:col-span-2 sm:p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold">Review generated questions</p>
                    <p className="text-sm text-muted-foreground">{subject} · {examination} · {examYear}</p>
                  </div>
                  <span className="text-sm text-muted-foreground">{generatedQuestions.length} questions</span>
                </div>
                <div className="max-h-[50dvh] space-y-3 overflow-y-auto pr-1 sm:max-h-[420px] lg:max-h-[520px]">
                  {generatedQuestions.map((question, index) => <div key={index} className="rounded-lg border bg-card p-3 space-y-2">
                    <p className="break-words text-sm font-semibold">{index + 1}. {question.question_text}</p>
                    {(["a", "b", "c", "d", "e"] as const).map(option => { const value = question[`option_${option}` as keyof LiveQuizQuestionInput]; return value ? <p key={option} className="break-words text-sm text-muted-foreground">{option.toUpperCase()}. {value}</p> : null; })}
                    <p className="break-words text-sm text-primary">Answer: {question.correct_answer}</p>
                    <p className="break-words text-xs font-semibold text-muted-foreground">Topic: {question.topic || aiTopic}</p>
                  </div>)}
                </div>
                <Button type="button" variant="outline" className="w-full rounded-xl" onClick={() => setGeneratedQuestions(null)}>Regenerate questions</Button>
              </div>}

              <Button className="h-12 w-full rounded-xl text-base font-semibold sm:col-span-2" onClick={handleCreate} disabled={loading || questionBankSubjectUnavailable}>
                {loading ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> {questionSource === "ai" && !generatedQuestions ? "Generating questions..." : "Creating room..."}</> : questionSource === "ai" && !generatedQuestions ? "Generate questions" : "Create Quiz Room"}
              </Button>
            </section>
          </motion.div>
        )}

        {view === "join" && (
          <motion.div initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: shouldReduceMotion ? 0 : 0.2 }} className="mx-auto grid w-full min-w-0 max-w-3xl grid-cols-1 gap-4 sm:grid-cols-[minmax(0,1fr)_10rem] sm:items-end">
            <div className="sm:col-span-2">
              <h2 className="text-xl font-extrabold">Join a quiz</h2>
              <p className="mt-1 text-sm text-muted-foreground">Enter the room code shared by the host.</p>
            </div>
            <div className="min-w-0 space-y-2">
              <Label className="text-sm font-semibold">Room Code</Label>
              <Input value={roomCode} onChange={e => setRoomCode(e.target.value.toUpperCase())} placeholder="Enter room code" className="h-14 min-w-0 rounded-xl text-center text-xl font-bold tracking-[0.2em] sm:text-2xl sm:tracking-[0.3em]" maxLength={6} />
            </div>
            <Button className="h-12 w-full rounded-xl text-base font-semibold" onClick={handleJoin} disabled={loading || !roomCode.trim()}>
              {loading ? <><Loader2 className="h-4 w-4 animate-spin mr-2" /> Joining...</> : "Join Room"}
            </Button>
          </motion.div>
        )}

        {view === "history" && (
          <LiveQuizHostHistory
            history={hostHistory}
            loading={hostHistoryLoading}
            error={hostHistoryError}
            deletingRoomId={deletingHostRoomId}
            onRetry={() => void loadHostHistory()}
            onOpenReport={(code) => navigate(`/quiz-room/${encodeURIComponent(code)}`)}
            onDelete={deleteHostHistoryRoom}
          />
        )}
      </main>

      {/* Paywall Modal */}
      <Dialog open={showPaywall} onOpenChange={setShowPaywall}>
        <DialogContent className="max-w-sm p-0 overflow-hidden rounded-3xl border-0 shadow-2xl">
          <DialogTitle className="sr-only">Free Live Quiz Limit Reached</DialogTitle>
          <DialogDescription className="sr-only">You have used both free Live Quiz sessions. Upgrade to ROCKCBT PRO to create more rooms.</DialogDescription>
          <div className="h-20 bg-gradient-to-r from-primary via-[hsl(262,83%,58%)] to-primary relative overflow-hidden flex items-center justify-center">
            <div className="text-center">
              <Crown className="h-7 w-7 text-primary-foreground mx-auto mb-1" />
              <p className="text-primary-foreground font-bold text-sm">Free Live Quiz Limit Reached</p>
            </div>
          </div>
          <div className="p-6 space-y-4">
            <p className="text-muted-foreground text-center text-sm">You have used both of your 2 free Live Quiz sessions. Upgrade to ROCKCBT PRO to create more rooms and continue practising.</p>
            <div className="space-y-2">
              {paywallBenefits.map((b, i) => (
                <div key={i} className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-[hsl(var(--success))] shrink-0" />
                  <span className="text-sm">{b}</span>
                </div>
              ))}
            </div>
            <Button className="w-full h-11" onClick={() => { setShowPaywall(false); navigate("/dashboard?payment=subscribe"); }}>
              <CreditCard className="h-4 w-4 mr-2" /> Upgrade to PRO — ₦2,500
            </Button>
            <Button variant="ghost" className="w-full" onClick={() => setShowPaywall(false)}>Maybe Later</Button>
            <div className="flex items-center justify-center gap-1 text-[10px] text-muted-foreground">
              <Shield className="h-3 w-3" /> Secure payment via Paystack
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default LiveQuiz;
