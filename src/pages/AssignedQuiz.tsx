import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { SUBJECTS } from "@/lib/subjects";

import DesktopHeader from "@/components/DesktopHeader";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ArrowLeft, BookOpenCheck, CalendarClock, Check, ClipboardList, Copy, Loader2, Share2, Users } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

type ExamBoard = "JAMB" | "WAEC" | "NECO";
type QuestionSource = "ai" | "past";
type AssignmentQuestion = { question_text: string; passage?: string | null; option_a: string; option_b: string; option_c: string; option_d: string; option_e?: string | null; diagram_url?: string | null; topic?: string | null; correct_answer: string; explanation?: string | null; exam_hint?: string | null; provider_id?: string };
type QuizClass = { id: string; name: string; description?: string | null; invite_code: string; joined_at?: string };
type TeacherAttempt = { user_id: string; display_name: string; status: string; score: number | null; total_questions: number; submitted_at: string | null };
type TeacherAssignment = { id: string; title: string; subject: string; room_code: string; num_questions: number; assignment_deadline: string; status: string; attempt_count: number; submitted_count: number; attempts: TeacherAttempt[] };

const localDateTime = (date: Date) => {
  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
};

const AssignedQuiz = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("");
  const [board, setBoard] = useState<ExamBoard>("JAMB");
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [questionCount, setQuestionCount] = useState("20");
  const [questionSource, setQuestionSource] = useState<QuestionSource>("past");
  const [topic, setTopic] = useState("");
  const [previewQuestions, setPreviewQuestions] = useState<AssignmentQuestion[]>([]);
  const [previewToken, setPreviewToken] = useState("");
  const [previewing, setPreviewing] = useState(false);
  const [durationMinutes, setDurationMinutes] = useState("30");
  const [deadline, setDeadline] = useState(() => localDateTime(new Date(Date.now() + 24 * 60 * 60 * 1000)));
  const [capacity, setCapacity] = useState("100");
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<{ code: string; deadline: string; count: number } | null>(null);
  const [ownedClasses, setOwnedClasses] = useState<QuizClass[]>([]);
  const [joinedClasses, setJoinedClasses] = useState<QuizClass[]>([]);
  const [selectedClass, setSelectedClass] = useState("open");
  const [className, setClassName] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [classBusy, setClassBusy] = useState(false);
  const [rosterClassId, setRosterClassId] = useState<string | null>(null);
  const [roster, setRoster] = useState<Array<{ student_id: string; display_name: string | null; joined_at: string }>>([]);
  const [teacherAssignments, setTeacherAssignments] = useState<TeacherAssignment[]>([]);
  const [assignmentsBusy, setAssignmentsBusy] = useState(false);
  const [step, setStep] = useState(1);

  const loadClasses = useCallback(async () => {
    const { data, error } = await supabase.functions.invoke("assigned-quiz", { body: { action: "class_list" } });
    if (error) throw error;
    if (data?.error) throw new Error(data.error);
    setOwnedClasses(data.owned_classes ?? []);
    setJoinedClasses(data.joined_classes ?? []);
  }, []);

  const loadTeacherAssignments = useCallback(async () => {
    setAssignmentsBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke("assigned-quiz", { body: { action: "teacher_assignments" } });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      setTeacherAssignments(data.assignments ?? []);
    } finally {
      setAssignmentsBusy(false);
    }
  }, []);

  useEffect(() => {
    loadClasses().catch(error => toast({
      title: "Could not load classes",
      description: error instanceof Error ? error.message : "Please try again.",
      variant: "destructive",
    }));
  }, [loadClasses, toast]);

  useEffect(() => {
    loadTeacherAssignments().catch(error => toast({
      title: "Could not load assignments",
      description: error instanceof Error ? error.message : "Please try again.",
      variant: "destructive",
    }));
  }, [loadTeacherAssignments, toast]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!document.hidden) void loadTeacherAssignments().catch(() => {});
    }, 15000);
    return () => window.clearInterval(timer);
  }, [loadTeacherAssignments]);

  const years = useMemo(() => Array.from({ length: new Date().getFullYear() - 1999 + 1 }, (_, i) => String(new Date().getFullYear() - i)), []);


  const createClass = async () => {
    if (!className.trim()) return;
    setClassBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke("assigned-quiz", {
        body: { action: "class_create", name: className.trim() },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      setClassName("");
      await loadClasses();
      if (data?.class?.id) setSelectedClass(data.class.id);
      toast({ title: "Class created", description: `Invite code: ${data.class.invite_code}` });
    } catch (error) {
      toast({ title: "Could not create class", description: error instanceof Error ? error.message : "Please try again.", variant: "destructive" });
    } finally {
      setClassBusy(false);
    }
  };


  const viewRoster = async (classId: string) => {
    setClassBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke("assigned-quiz", {
        body: { action: "class_roster", class_id: classId },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      setRoster(data.members ?? []);
      setRosterClassId(classId);
    } catch (error) {
      toast({ title: "Could not load class students", description: error instanceof Error ? error.message : "Please try again.", variant: "destructive" });
    } finally {
      setClassBusy(false);
    }
  };

  const joinClass = async () => {
    if (!joinCode.trim()) return;
    setClassBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke("assigned-quiz", {
        body: { action: "class_join", invite_code: joinCode.trim() },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      setJoinCode("");
      await loadClasses();
      toast({ title: "You joined the class", description: data?.joined?.name });
    } catch (error) {
      toast({ title: "Could not join class", description: error instanceof Error ? error.message : "Please check the code.", variant: "destructive" });
    } finally {
      setClassBusy(false);
    }
  };

  const previewAssignmentQuestions = async () => {
    const count = Number(questionCount);
    if (!subject || !Number.isInteger(count) || count < 1 || count > 100) { toast({ title: "Choose a subject and a valid question count (1–100).", variant: "destructive" }); return; }
    if (questionSource === "ai" && !topic.trim()) { toast({ title: "Enter a topic for AI-generated questions.", variant: "destructive" }); return; }
    setPreviewing(true); setPreviewQuestions([]); setPreviewToken("");
    try {
      const { data, error } = await supabase.functions.invoke("assigned-quiz", { body: questionSource === "ai"
        ? { action: "preview_ai_questions", subject, topic: topic.trim(), examination: board, exam_year: Number(year), num_questions: count }
        : { action: "preview_past_questions", subject, examination: board, exam_year: Number(year), num_questions: count } });
      if (error) { let message = error.message; try { const payload = await error.context?.json(); if (typeof payload?.error === "string") message = payload.error; } catch { /* use SDK message */ } throw new Error(message); }
      if (data?.error) throw new Error(data.error);
      if (!Array.isArray(data?.questions) || data.questions.length !== count) throw new Error("The server did not prepare the complete question set.");
      if (typeof data.preview_token !== "string" || !data.preview_token) throw new Error("A secure preview could not be created. Prepare the questions again.");
      setPreviewQuestions(data.questions as AssignmentQuestion[]); setPreviewToken(data.preview_token);
      toast({ title: "Questions ready to review", description: data.questions.length + " questions loaded." });
    } catch (error) { setPreviewQuestions([]); setPreviewToken(""); toast({ title: "Could not prepare questions", description: error instanceof Error ? error.message : "Please try again.", variant: "destructive" }); }
    finally { setPreviewing(false); }
  };

  const createAssignment = async () => {
    const count = Number(questionCount);
    const duration = Number(durationMinutes);
    const maxParticipants = Number(capacity);
    const deadlineDate = new Date(deadline);
    if (!title.trim() || !subject) {
      toast({ title: "Add an assignment title and choose a subject.", variant: "destructive" });
      return;
    }
    if (previewQuestions.length !== count || !previewToken) {
      toast({ title: "Preview the complete question set before creating the assignment.", variant: "destructive" });
      return;
    }
    if (!Number.isInteger(count) || count < 1 || count > 100 ||
        !Number.isInteger(duration) || duration < 1 || duration > 1440 ||
        !Number.isInteger(maxParticipants) || maxParticipants < 2 || maxParticipants > 1000 ||
        Number.isNaN(deadlineDate.getTime()) || deadlineDate.getTime() <= Date.now() ||
        deadlineDate.getTime() > Date.now() + 90 * 24 * 60 * 60 * 1000) {
      toast({ title: "Check the question count, duration, participant limit and deadline. The deadline must be within 90 days.", variant: "destructive" });
      return;
    }
    setCreating(true);
    try {
      const { data, error } = await supabase.functions.invoke("assigned-quiz", {
        body: {
          action: "create",
          title: title.trim(),
          subject,
          num_questions: count,
          duration_seconds: duration * 60,
          assignment_deadline: deadlineDate.toISOString(),
          max_participants: maxParticipants,
          allow_late_join: selectedClass === "open",
          class_id: selectedClass === "open" ? null : selectedClass,
          quiz_type: "examination",
          examination: board,
          exam_year: Number(year),
          question_source: questionSource,
          questions: previewQuestions,
          preview_token: previewToken,
        },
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
      const code = data?.assignment?.room_code;
      if (typeof code !== "string" || !code) throw new Error("The server did not return an assignment code.");
      setCreated({ code, deadline: deadlineDate.toLocaleString(), count });
      await loadTeacherAssignments();
      toast({ title: "Assignment created", description: "Share the code with your students." });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Please try again.";
      if (/preview.*expired|expired.*preview/i.test(message)) {
        setPreviewQuestions([]);
        setPreviewToken("");
        setStep(3);
        toast({
          title: "Question preview expired",
          description: "Prepare and review the questions again. Secure previews expire after 15 minutes.",
          variant: "destructive",
        });
      } else {
        toast({
          title: "Could not create assignment",
          description: message,
          variant: "destructive",
        });
      }
    } finally {
      setCreating(false);
    }
  };

  const shareUrl = created ? `${window.location.origin}/assigned-quiz/${created.code}` : "";
  const copyShare = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast({ title: "Assignment link copied" });
    } catch {
      toast({ title: "Copy failed", description: "Copy the assignment code instead.", variant: "destructive" });
    }
  };


  const stepLabels = ["Students", "Exam details", "Questions", "Exam rules", "Review"];
  const canContinue = () => {
    if (step === 1) return selectedClass === "open" || ownedClasses.some(item => item.id === selectedClass);
    if (step === 2) return Boolean(title.trim() && subject && board && year);
    if (step === 3) return previewQuestions.length === Number(questionCount) && Boolean(previewToken);
    if (step === 4) {
      const duration = Number(durationMinutes);
      const limit = Number(capacity);
      const due = new Date(deadline).getTime();
      return Number.isInteger(duration) && duration >= 1 && duration <= 1440 &&
        Number.isInteger(limit) && limit >= 2 && limit <= 1000 &&
        Number.isFinite(due) && due > Date.now() &&
        due <= Date.now() + 90 * 24 * 60 * 60 * 1000;
    }
    return true;
  };

  return (
    <div className="min-h-screen bg-background">
      <DesktopHeader profileName={null} isPro={false} />
      <main className="mx-auto w-full max-w-6xl space-y-5 px-4 pb-24 pt-6 sm:px-6">
        <Button variant="ghost" className="-ml-3" onClick={() => navigate("/live-quiz")}>
          <ArrowLeft className="mr-2 h-4 w-4" /> Back to Live Quiz
        </Button>

        <div className="space-y-2">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <BookOpenCheck className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight">Set an exam for students</h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Create an exam students take separately, at their own time, before your deadline.
            Each student gets one personal timed attempt.
          </p>
        </div>

        {created ? (
          <Card className="overflow-hidden rounded-2xl border-primary/30">
            <CardHeader>
              <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-full bg-primary/10 text-primary"><Check className="h-6 w-6" /></div>
              <CardTitle>Exam created successfully</CardTitle>
              <CardDescription>{created.count} questions · Submission deadline {created.deadline}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-xl border bg-muted/40 p-4 text-center">
                <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Student access code</p>
                <p className="mt-2 text-3xl font-black tracking-[0.2em]">{created.code}</p>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <Button onClick={copyShare} className="h-11"><Copy className="mr-2 h-4 w-4" /> Copy student link</Button>
                <Button variant="outline" className="h-11" onClick={() => {
                  const message = "You have a ROCKCBT exam. Open " + shareUrl + " and use code " + created.code + ".";
                  window.open("https://wa.me/?text=" + encodeURIComponent(message), "_blank", "noopener,noreferrer");
                }}><Share2 className="mr-2 h-4 w-4" /> Share on WhatsApp</Button>
              </div>
              <Alert><AlertDescription>Students sign in, open this link, and start their own attempt. Their personal timer begins only when they press Start exam. Keep the answer key private.</AlertDescription></Alert>
              <div className="space-y-3 rounded-xl border p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div><p className="font-semibold">Live class monitor</p><p className="text-xs text-muted-foreground">Progress refreshes automatically every 15 seconds.</p></div>
                  <Button size="sm" variant="outline" disabled={assignmentsBusy} onClick={() => void loadTeacherAssignments()}>{assignmentsBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Refresh results"}</Button>
                </div>
                {(() => {
                  const monitored = teacherAssignments.find(item => item.room_code === created.code);
                  if (!monitored) return <p className="text-sm text-muted-foreground">Waiting for the assignment report to load…</p>;
                  return <>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      <div className="rounded-lg bg-muted/50 p-3"><p className="text-xs text-muted-foreground">Joined / started</p><p className="text-xl font-bold tabular-nums">{monitored.attempt_count}</p></div>
                      <div className="rounded-lg bg-muted/50 p-3"><p className="text-xs text-muted-foreground">Submitted</p><p className="text-xl font-bold tabular-nums">{monitored.submitted_count}</p></div>
                      <div className="rounded-lg bg-muted/50 p-3"><p className="text-xs text-muted-foreground">Awaiting submission</p><p className="text-xl font-bold tabular-nums">{Math.max(0, monitored.attempt_count - monitored.submitted_count)}</p></div>
                    </div>
                    {monitored.attempts.length ? <div className="divide-y rounded-lg border">{monitored.attempts.map(attempt => <div key={attempt.user_id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm"><div className="min-w-0"><p className="truncate font-medium">{attempt.display_name}</p><p className="text-xs capitalize text-muted-foreground">{attempt.status.replaceAll("_", " ")}</p></div><div className="shrink-0 text-right">{attempt.status === "submitted" || attempt.status === "expired" ? <p className="font-semibold tabular-nums">{attempt.score ?? 0}/{attempt.total_questions * 10}</p> : <p className="text-xs text-muted-foreground">In progress</p>}{attempt.submitted_at && <p className="text-xs text-muted-foreground">{new Date(attempt.submitted_at).toLocaleString()}</p>}</div></div>)}</div> : <p className="text-sm text-muted-foreground">No students have started yet. Their attempts will appear here.</p>}
                  </>;
                })()}
              </div>

              <Button variant="outline" className="w-full" onClick={() => {
                setCreated(null);
                setTitle("");
                setSubject("");
                setPreviewQuestions([]);
                setPreviewToken("");
                setStep(1);
              }}>Set another exam</Button>
            </CardContent>
          </Card>
        ) : (
          <>
            <div className="assigned-setup-layout">
            <Card className="rounded-2xl assigned-setup-form">
              <CardHeader className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-primary">Step {step} of 5</p>
                    <CardTitle className="mt-1 text-lg">{stepLabels[step - 1]}</CardTitle>
                  </div>
                  <span className="text-sm font-medium text-muted-foreground">{Math.round(step / 5 * 100)}%</span>
                </div>
                <div className="grid grid-cols-5 gap-1.5" aria-label="Exam setup progress">
                  {stepLabels.map((label, index) => (
                    <div key={label} className="space-y-1.5">
                      <div className={"h-1.5 rounded-full " + (index < step ? "bg-primary" : "bg-muted")} />
                      <p className={"hidden text-[10px] leading-tight sm:block " + (index + 1 === step ? "font-semibold text-foreground" : "text-muted-foreground")}>{label}</p>
                    </div>
                  ))}
                </div>
              </CardHeader>

              <CardContent className="space-y-6">
                {step === 1 && (
                  <div className="space-y-5">
                    <div>
                      <h2 className="text-base font-semibold">Who should receive this exam?</h2>
                      <p className="mt-1 text-sm text-muted-foreground">Choose whether anyone with the exam link can take it, or only students in one of your classes.</p>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <button type="button" onClick={() => setSelectedClass("open")} className={"rounded-xl border p-4 text-left transition-colors " + (selectedClass === "open" ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:border-primary/50")}>
                        <Users className="mb-3 h-5 w-5 text-primary" />
                        <p className="font-semibold">Anyone with the link</p>
                        <p className="mt-1 text-xs text-muted-foreground">Students can join before the deadline.</p>
                      </button>
                      <div className={"rounded-xl border p-4 " + (selectedClass !== "open" ? "border-primary bg-primary/5 ring-1 ring-primary" : "")}>
                        <Users className="mb-3 h-5 w-5 text-primary" />
                        <p className="font-semibold">A specific class</p>
                        <p className="mt-1 text-xs text-muted-foreground">Only students enrolled in the class can take the exam.</p>
                        <Select value={selectedClass === "open" ? "" : selectedClass} onValueChange={setSelectedClass}>
                          <SelectTrigger className="mt-3 h-11"><SelectValue placeholder="Choose your class" /></SelectTrigger>
                          <SelectContent>{ownedClasses.map(item => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent>
                        </Select>
                      </div>
                    </div>
                    {ownedClasses.length === 0 && (
                      <Alert><AlertDescription>You have not created a class yet. You can still choose “Anyone with the link”. To restrict an exam to a class, open Class management below and create a class first.</AlertDescription></Alert>
                    )}
                    <p className="text-xs text-muted-foreground">You can manage classes separately below. Joining a class is not required to create an exam.</p>
                  </div>
                )}

                {step === 2 && (
                  <div className="space-y-5">
                    <div>
                      <h2 className="text-base font-semibold">What exam are you setting?</h2>
                      <p className="mt-1 text-sm text-muted-foreground">Give it a clear name and choose the examination, year and subject.</p>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="assignment-title">Exam title</Label>
                      <Input id="assignment-title" value={title} onChange={e => setTitle(e.target.value)} maxLength={120} placeholder="e.g. Biology revision test - Week 3" className="h-11" />
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-2">
                        <Label>Examination</Label>
                        <Select value={board} onValueChange={v => {
                          if (["JAMB", "WAEC", "NECO"].includes(v)) {
                            const nextBoard = v as ExamBoard;
                            setBoard(nextBoard);
                            setSubject("");
                            setPreviewQuestions([]);
                            setPreviewToken("");
                          }
                        }}>
                          <SelectTrigger className="h-11"><SelectValue /></SelectTrigger>
                          <SelectContent><SelectItem value="JAMB">JAMB</SelectItem><SelectItem value="WAEC">WAEC</SelectItem><SelectItem value="NECO">NECO</SelectItem></SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <Label>Exam year</Label>
                        <Select value={year} onValueChange={v => { setYear(v); setSubject(""); setPreviewQuestions([]); setPreviewToken(""); }}>
                          <SelectTrigger className="h-11"><SelectValue /></SelectTrigger>
                          <SelectContent>{years.map(y => <SelectItem key={y} value={y}>{y}</SelectItem>)}</SelectContent>
                        </Select>
                      </div>
                    </div>
                    <div className="space-y-2">
                      <Label>Subject</Label>
                      <Select value={subject} onValueChange={v => { setSubject(v); setPreviewQuestions([]); setPreviewToken(""); }}>
                        <SelectTrigger className="h-11"><SelectValue placeholder="Choose a subject" /></SelectTrigger>
                        <SelectContent>{SUBJECTS.map(item => <SelectItem key={item.id} value={item.name}>{item.name}</SelectItem>)}</SelectContent>
                      </Select>
                    </div>
                  </div>
                )}

                {step === 3 && (
                  <div className="space-y-5">
                    <div>
                      <h2 className="text-base font-semibold">Choose the questions</h2>
                      <p className="mt-1 text-sm text-muted-foreground">Use available past questions first, or create original questions with AI. You will review the full set before continuing.</p>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <Button type="button" variant={questionSource === "past" ? "default" : "outline"} className="h-auto min-h-14 justify-start whitespace-normal py-3 text-left" onClick={() => { setQuestionSource("past"); setPreviewQuestions([]); setPreviewToken(""); }}>
                        <BookOpenCheck className="mr-2 h-4 w-4 shrink-0" /> Past questions
                      </Button>
                      <Button type="button" variant={questionSource === "ai" ? "default" : "outline"} className="h-auto min-h-14 justify-start whitespace-normal py-3 text-left" onClick={() => { setQuestionSource("ai"); setPreviewQuestions([]); setPreviewToken(""); }}>
                        <ClipboardList className="mr-2 h-4 w-4 shrink-0" /> Generate with AI
                      </Button>
                    </div>
                    {questionSource === "ai" ? (
                      <div className="space-y-2">
                        <Label htmlFor="assignment-topic">Topic or area to cover</Label>
                        <Input id="assignment-topic" value={topic} onChange={e => { setTopic(e.target.value); setPreviewQuestions([]); setPreviewToken(""); }} maxLength={300} placeholder="e.g. Cell structure and photosynthesis" className="h-11" />
                        <p className="text-xs text-muted-foreground">AI creates original questions for the selected subject and examination.</p>
                      </div>
                    ) : (
                      <Alert><AlertDescription>We’ll check available past-question sources automatically. If there are not enough matching questions, you can use AI-generated questions instead.</AlertDescription></Alert>
                    )}
                    <div className="space-y-2">
                      <Label htmlFor="assignment-count">Number of questions (1–100)</Label>
                      <Input id="assignment-count" type="number" min="1" max="100" value={questionCount} onChange={e => { setQuestionCount(e.target.value); setPreviewQuestions([]); setPreviewToken(""); }} className="h-11" />
                    </div>
                    <Button type="button" variant="outline" className="h-11 w-full" onClick={previewAssignmentQuestions} disabled={previewing || !subject || (questionSource === "ai" && !topic.trim())}>
                      {previewing ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Preparing questions...</> : "Fetch and preview questions"}
                    </Button>
                    {previewQuestions.length > 0 && (
                      <div className="space-y-3">
                        <Alert><AlertDescription>{previewQuestions.length} questions loaded. Review the questions below before continuing. Correct answers are visible only to you.</AlertDescription></Alert>
                        <div className="max-h-[520px] space-y-3 overflow-y-auto pr-1">
                          {previewQuestions.map((q, index) => (
                            <div key={q.provider_id || index} className="space-y-2 rounded-lg bg-muted/40 p-3">
                              <p className="text-sm font-semibold">{index + 1}. {q.question_text}</p>
                              {q.passage && <p className="whitespace-pre-wrap rounded-md bg-background p-2 text-xs leading-relaxed">{q.passage}</p>}
                              {q.diagram_url && <img src={q.diagram_url} alt={"Question " + (index + 1) + " diagram"} className="max-h-48 w-full object-contain" loading="lazy" />}
                              <div className="grid gap-1 text-xs sm:grid-cols-2">
                                {(["A", "B", "C", "D", "E"] as const).map(letter => {
                                  const key = ("option_" + letter.toLowerCase()) as "option_a" | "option_b" | "option_c" | "option_d" | "option_e";
                                  const value = q[key];
                                  return value ? <p key={letter} className={q.correct_answer === letter ? "font-semibold text-primary" : "text-muted-foreground"}>{letter}. {value}{q.correct_answer === letter ? " ✓" : ""}</p> : null;
                                })}
                              </div>
                              {q.explanation && <p className="text-xs text-muted-foreground">Explanation: {q.explanation}</p>}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {step === 4 && (
                  <div className="space-y-5">
                    <div>
                      <h2 className="text-base font-semibold">Set the exam rules</h2>
                      <p className="mt-1 text-sm text-muted-foreground">These settings control how long each student gets and when everyone must finish.</p>
                    </div>
                    <div className="rounded-xl border bg-muted/30 p-4">
                      <p className="font-semibold">Two different time settings</p>
                      <p className="mt-1 text-sm text-muted-foreground"><strong>Time limit</strong> starts separately for each student when they press Start exam.</p>
                      <p className="mt-1 text-sm text-muted-foreground"><strong>Submission deadline</strong> is the final date and time by which every attempt must be submitted.</p>
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-2">
                        <Label htmlFor="assignment-duration">Time limit per student (minutes)</Label>
                        <Input id="assignment-duration" type="number" min="1" max="1440" value={durationMinutes} onChange={e => setDurationMinutes(e.target.value)} className="h-11" />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="assignment-capacity">Maximum number of students</Label>
                        <Input id="assignment-capacity" type="number" min="2" max="1000" value={capacity} onChange={e => setCapacity(e.target.value)} className="h-11" />
                      </div>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="assignment-deadline">Submission deadline</Label>
                      <Input id="assignment-deadline" type="datetime-local" min={localDateTime(new Date())} value={deadline} onChange={e => setDeadline(e.target.value)} className="h-11" />
                      <p className="text-xs text-muted-foreground">Students must start and finish before this deadline. The personal timer may be shorter than the time remaining until the deadline.</p>
                    </div>
                  </div>
                )}

                {step === 5 && (
                  <div className="space-y-5">
                    <div>
                      <h2 className="text-base font-semibold">Check everything before creating</h2>
                      <p className="mt-1 text-sm text-muted-foreground">Confirm these details. The exam is not shared with students until you create it.</p>
                    </div>
                    <div className="divide-y rounded-xl border">
                      <div className="flex justify-between gap-4 p-3 text-sm"><span className="text-muted-foreground">Who can take it</span><span className="text-right font-medium">{selectedClass === "open" ? "Anyone with the link" : ownedClasses.find(item => item.id === selectedClass)?.name || "Selected class"}</span></div>
                      <div className="flex justify-between gap-4 p-3 text-sm"><span className="text-muted-foreground">Title</span><span className="text-right font-medium">{title}</span></div>
                      <div className="flex justify-between gap-4 p-3 text-sm"><span className="text-muted-foreground">Examination</span><span className="font-medium">{board} · {year}</span></div>
                      <div className="flex justify-between gap-4 p-3 text-sm"><span className="text-muted-foreground">Subject</span><span className="font-medium">{subject}</span></div>
                      <div className="flex justify-between gap-4 p-3 text-sm"><span className="text-muted-foreground">Question source</span><span className="font-medium">{questionSource === "past" ? "Past questions" : "AI-generated"}</span></div>
                      {questionSource === "ai" && <div className="flex justify-between gap-4 p-3 text-sm"><span className="text-muted-foreground">Topic</span><span className="text-right font-medium">{topic}</span></div>}
                      <div className="flex justify-between gap-4 p-3 text-sm"><span className="text-muted-foreground">Questions</span><span className="font-medium">{previewQuestions.length}</span></div>
                      <div className="flex justify-between gap-4 p-3 text-sm"><span className="text-muted-foreground">Time per student</span><span className="font-medium">{durationMinutes} minutes</span></div>
                      <div className="flex justify-between gap-4 p-3 text-sm"><span className="text-muted-foreground">Student limit</span><span className="font-medium">{capacity}</span></div>
                      <div className="flex justify-between gap-4 p-3 text-sm"><span className="text-muted-foreground">Submission deadline</span><span className="text-right font-medium">{new Date(deadline).toLocaleString()}</span></div>
                    </div>
                    <Alert><AlertDescription>Each student gets one attempt. Their own countdown starts when they begin. Refreshing the page restores their saved answers and timer. Their submission does not affect other students.</AlertDescription></Alert>
                  </div>
                )}

                <div className="flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
                  <Button type="button" variant="ghost" onClick={() => step === 1 ? navigate("/live-quiz") : setStep(current => Math.max(1, current - 1))}>
                    <ArrowLeft className="mr-2 h-4 w-4" /> {step === 1 ? "Cancel" : "Previous"}
                  </Button>
                  {step < 5 ? (
                    <Button type="button" className="h-11 w-full sm:w-auto" onClick={() => setStep(current => Math.min(5, current + 1))} disabled={!canContinue()}>
                      Continue <ArrowLeft className="ml-2 h-4 w-4 rotate-180" />
                    </Button>
                  ) : (
                    <Button className="h-11 w-full sm:w-auto" onClick={createAssignment} disabled={creating || !canContinue()}>
                      {creating ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Creating exam...</> : <><CalendarClock className="mr-2 h-4 w-4" /> Create exam and get link</>}
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
            <aside className="assigned-setup-preview">
              <Card className="rounded-2xl border-dashed">
                <CardContent className="flex min-h-[250px] flex-col items-center justify-center p-6 text-center">
                  <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary"><BookOpenCheck className="h-6 w-6" /></div>
                  <h2 className="text-lg font-bold">Assignment preview</h2>
                  <p className="mt-1 max-w-sm text-sm text-muted-foreground">Review your exam setup as you move through the steps. Students will receive their own timed attempt.</p>
                  <div className="mt-5 w-full space-y-2 rounded-xl bg-muted/40 p-4 text-left text-sm">
                    <div className="flex justify-between gap-3"><span className="text-muted-foreground">Title</span><span className="max-w-[65%] truncate font-medium">{title || "Not set yet"}</span></div>
                    <div className="flex justify-between gap-3"><span className="text-muted-foreground">Exam</span><span className="font-medium">{board} · {year}</span></div>
                    <div className="flex justify-between gap-3"><span className="text-muted-foreground">Subject</span><span className="font-medium">{subject || "Not selected"}</span></div>
                    <div className="flex justify-between gap-3"><span className="text-muted-foreground">Questions</span><span className="font-medium">{previewQuestions.length || questionCount}</span></div>
                    <div className="flex justify-between gap-3"><span className="text-muted-foreground">Time per student</span><span className="font-medium">{durationMinutes} min</span></div>
                    <div className="flex justify-between gap-3"><span className="text-muted-foreground">Question source</span><span className="font-medium">{questionSource === "past" ? "Past questions" : "AI-generated"}</span></div>
                  </div>
                  <p className="mt-4 text-xs text-muted-foreground">Step {step} of 5 · {Math.round(step / 5 * 100)}% complete</p>
                </CardContent>
              </Card>
            </aside>
            </div>

            <details className="rounded-2xl border bg-card p-4">
              <summary className="cursor-pointer list-none font-semibold">Class management <span className="ml-1 text-xs font-normal text-muted-foreground">· Create classes, invite students and view your roster</span></summary>
              <div className="mt-4 space-y-4">
                <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
                  <Input value={className} onChange={e => setClassName(e.target.value)} maxLength={100} placeholder="New class name" className="h-11" />
                  <Button variant="outline" onClick={createClass} disabled={classBusy || !className.trim()}>{classBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Create class"}</Button>
                </div>
                {ownedClasses.length > 0 ? ownedClasses.map(item => (
                  <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3">
                    <div className="min-w-0"><p className="font-semibold">{item.name}</p><p className="text-xs text-muted-foreground">Class invite code: <span className="font-mono font-bold">{item.invite_code}</span></p></div>
                    <div className="flex gap-1">
                      <Button size="sm" variant="ghost" disabled={classBusy} onClick={() => void viewRoster(item.id)}>View students</Button>
                      <Button size="sm" variant="ghost" onClick={() => void navigator.clipboard.writeText(item.invite_code).then(() => toast({ title: "Class code copied" })).catch(() => toast({ title: "Copy failed", variant: "destructive" }))}><Copy className="mr-1 h-3 w-3" /> Copy code</Button>
                    </div>
                  </div>
                )) : <p className="text-sm text-muted-foreground">No classes created yet.</p>}
                {rosterClassId && (
                  <div className="space-y-2 rounded-xl border p-3">
                    <div className="flex items-center justify-between"><p className="font-semibold">Enrolled students ({roster.length})</p><Button size="sm" variant="ghost" onClick={() => setRosterClassId(null)}>Close</Button></div>
                    {roster.length ? roster.map(member => <div key={member.student_id} className="flex justify-between gap-3 border-t py-2 text-sm"><span>{member.display_name || "Student"}</span><span className="text-xs text-muted-foreground">{new Date(member.joined_at).toLocaleDateString()}</span></div>) : <p className="text-sm text-muted-foreground">No students have joined yet.</p>}
                  </div>
                )}
                {joinedClasses.length > 0 && <div className="space-y-2"><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Classes you joined</p>{joinedClasses.map(item => <div key={item.id} className="rounded-xl border p-3 text-sm">{item.name}</div>)}</div>}
                <div className="grid gap-2 border-t pt-3 sm:grid-cols-[1fr_auto]">
                  <Input value={joinCode} onChange={e => setJoinCode(e.target.value.toUpperCase().slice(0, 8))} maxLength={8} placeholder="8-character class invite code" className="h-11 uppercase" />
                  <Button variant="outline" onClick={joinClass} disabled={classBusy || joinCode.trim().length !== 8}>Join a class</Button>
                </div>
              </div>
            </details>

            <details className="rounded-2xl border bg-card p-4">
              <summary className="cursor-pointer list-none font-semibold">Your assigned exams <span className="ml-1 text-xs font-normal text-muted-foreground">· Monitor student progress and scores</span></summary>
              <div className="mt-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm text-muted-foreground">Only you can see this teacher report.</p>
                  <Button size="sm" variant="outline" disabled={assignmentsBusy} onClick={() => void loadTeacherAssignments()}>{assignmentsBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Refresh"}</Button>
                </div>
                {teacherAssignments.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{assignmentsBusy ? "Loading exams..." : "Your exams will appear here after you create one."}</p>
                ) : teacherAssignments.map(assignment => (
                  <div key={assignment.id} className="space-y-3 rounded-xl border p-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0"><p className="font-semibold">{assignment.title || assignment.subject}</p><p className="text-xs text-muted-foreground">{assignment.subject} · Code <span className="font-mono font-semibold">{assignment.room_code}</span></p><p className="text-xs text-muted-foreground">Deadline: {new Date(assignment.assignment_deadline).toLocaleString()}</p></div>
                      <div className="text-right text-xs"><p className="font-semibold">{assignment.submitted_count}/{assignment.attempt_count} submitted</p><p className="text-muted-foreground">{assignment.num_questions} questions</p></div>
                    </div>
                    {assignment.attempts.length ? <div className="divide-y rounded-lg border">{assignment.attempts.map(attempt => <div key={attempt.user_id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm"><div className="min-w-0"><p className="truncate font-medium">{attempt.display_name}</p><p className="text-xs capitalize text-muted-foreground">{attempt.status.replaceAll("_", " ")}</p></div><div className="shrink-0 text-right">{attempt.status === "submitted" || attempt.status === "expired" ? <p className="font-semibold tabular-nums">{attempt.score ?? 0}/{attempt.total_questions * 10}</p> : <p className="text-xs text-muted-foreground">Score pending</p>}{attempt.submitted_at && <p className="text-xs text-muted-foreground">{new Date(attempt.submitted_at).toLocaleString()}</p>}</div></div>)}</div> : <p className="text-xs text-muted-foreground">No students have started this exam yet.</p>}
                  </div>
                ))}
              </div>
            </details>
          </>
        )}
      </main>
    </div>
  );

};

export default AssignedQuiz;
