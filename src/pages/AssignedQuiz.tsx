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
type ProviderCatalogItem = { examination: ExamBoard; year: number; subject: string; name?: string };
type QuestionSource = "ai" | "sdashapi";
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
  const [providerCatalog, setProviderCatalog] = useState<ProviderCatalogItem[]>([]);
  const [providerCatalogLoading, setProviderCatalogLoading] = useState(true);
  const [providerCatalogError, setProviderCatalogError] = useState("");
  const [board, setBoard] = useState<ExamBoard>("JAMB");
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [questionCount, setQuestionCount] = useState("20");
  const [questionSource, setQuestionSource] = useState<QuestionSource>("sdashapi");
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
    let active = true;
    const loadProviderCatalog = async () => {
      setProviderCatalogLoading(true);
      const { data, error } = await supabase.functions.invoke("sdashapi-catalog", { body: {} });
      if (!active) return;
      if (!error && data?.active === true && Array.isArray(data.catalog)) {
        const catalog = data.catalog as ProviderCatalogItem[];
        setProviderCatalog(catalog);
        const latestJambYear = [...new Set(catalog.filter(item => item.examination === "JAMB").map(item => item.year))].sort((a, b) => b - a)[0];
        if (latestJambYear) setYear(String(latestJambYear));
        setProviderCatalogError("");
      } else {
        setProviderCatalog([]);
        setProviderCatalogError(data?.message || error?.message || "SdashAPI catalogue is not active. Configure the server token to enable past-question assignments.");
      }
      setProviderCatalogLoading(false);
    };
    void loadProviderCatalog();
    return () => { active = false; };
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

  const years = useMemo(() => {
    if (questionSource === "sdashapi" && providerCatalog.length) {
      return [...new Set(providerCatalog.filter(item => item.examination === board).map(item => String(item.year)))].sort((a, b) => Number(b) - Number(a));
    }
    return Array.from({ length: new Date().getFullYear() - 1999 + 1 }, (_, i) => String(new Date().getFullYear() - i));
  }, [board, providerCatalog, questionSource]);
  const availableProviderSubjects = useMemo(
    () => providerCatalog.filter(item => item.examination === board && String(item.year) === year),
    [providerCatalog, board, year],
  );
  const providerSubjectSlug = availableProviderSubjects.find(item => item.name?.toLowerCase() === subject.toLowerCase() || item.subject.toLowerCase() === subject.toLowerCase())?.subject;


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
    if (!subject || !Number.isInteger(count) || count < 1 || count > 100) {
      toast({ title: "Choose a subject and a valid question count (1–100).", variant: "destructive" });
      return;
    }
    if (questionSource === "ai" && !topic.trim()) {
      toast({ title: "Enter a topic for AI-generated questions.", variant: "destructive" });
      return;
    }
    setPreviewing(true);
    setPreviewQuestions([]);
    setPreviewToken("");
    try {
      let questions: AssignmentQuestion[] = [];
      if (questionSource === "ai") {
        for (let remaining = count; remaining > 0;) {
          // The shared AI generator requires batches of 5–50. Request at least 5
          // for a final short batch, then keep only the number the teacher requested.
          const batchCount = Math.min(50, Math.max(5, remaining));
          const { data, error } = await supabase.functions.invoke("live-quiz", {
            body: { action: "generate", subject, topic: topic.trim(), num_questions: batchCount, difficulty: "mixed", quiz_type: "examination", examination: board, exam_year: Number(year) },
          });
          if (error) throw new Error(await getFunctionErrorMessage(error, "AI question generation failed."));
          if (data?.error) throw new Error(data.error);
          if (!Array.isArray(data?.questions) || data.questions.length !== batchCount) throw new Error("AI did not return the complete question batch.");
          questions = questions.concat((data.questions as AssignmentQuestion[]).slice(0, remaining));
          remaining -= Math.min(batchCount, remaining);
        }
      } else {
        const providerSubject = providerSubjectSlug;
        if (!providerSubject) throw new Error("This subject is not listed in the active SdashAPI catalogue for the selected examination and year.");
        const { data, error } = await supabase.functions.invoke("assigned-quiz", {
          body: { action: "preview_sdashapi", provider_subject: providerSubject, examination: board, exam_year: Number(year), num_questions: count },
        });
        if (error) {
          let message = error.message;
          try { const payload = await error.context?.json(); if (typeof payload?.error === "string") message = payload.error; } catch { /* use SDK message */ }
          throw new Error(message);
        }
        if (data?.error) throw new Error(data.error);
        if (!Array.isArray(data?.questions)) throw new Error("SdashAPI did not return a valid preview.");
        questions = data.questions as AssignmentQuestion[];
        if (typeof data.preview_token !== "string" || !data.preview_token) throw new Error("SdashAPI did not return a secure preview token. Fetch the questions again.");
        setPreviewToken(data.preview_token);
      }
      setPreviewQuestions(questions);
      toast({ title: "Questions ready to review", description: questions.length + " questions loaded." });
    } catch (error) {
      setPreviewQuestions([]);
      toast({ title: "Could not prepare questions", description: error instanceof Error ? error.message : "Please try again.", variant: "destructive" });
    } finally {
      setPreviewing(false);
    }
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
    if (previewQuestions.length !== count || (questionSource === "sdashapi" && !previewToken)) {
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
          provider_subject: questionSource === "sdashapi"
            ? providerSubjectSlug
            : undefined,
          questions: previewQuestions,
          preview_token: questionSource === "sdashapi" ? previewToken : undefined,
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
      toast({
        title: "Could not create assignment",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "destructive",
      });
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

  return (
    <div className="min-h-screen bg-background">
      <DesktopHeader profileName={null} isPro={false} />
      <main className="mx-auto w-full max-w-3xl space-y-5 px-4 pb-24 pt-6 sm:px-6">
        <Button variant="ghost" className="-ml-3" onClick={() => navigate("/live-quiz")}>
          <ArrowLeft className="mr-2 h-4 w-4" /> Back to Live Quiz
        </Button>
        <div className="space-y-2">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <BookOpenCheck className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight">Create an assigned exam</h1>
          <p className="max-w-xl text-sm text-muted-foreground">Set an exam students can take independently before your deadline. Each student gets their own timed attempt.</p>
        </div>


        <Card className="rounded-2xl">
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Users className="h-5 w-5 text-primary" /> Classes</CardTitle>
            <CardDescription>Create a class, share its invitation code, or join a teacher's class.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
              <Input value={className} onChange={e => setClassName(e.target.value)} maxLength={100} placeholder="New class name" className="h-11" />
              <Button variant="outline" onClick={createClass} disabled={classBusy || !className.trim()}>{classBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Create class"}</Button>
            </div>
            <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
              <Input value={joinCode} onChange={e => setJoinCode(e.target.value.toUpperCase().slice(0, 8))} maxLength={8} placeholder="Enter 8-character class code" className="h-11 uppercase" />
              <Button variant="outline" onClick={joinClass} disabled={classBusy || joinCode.trim().length !== 8}>Join class</Button>
            </div>
            {ownedClasses.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Classes you manage</p>
                {ownedClasses.map(item => (
                  <div key={item.id} className="flex items-center justify-between gap-3 rounded-xl border p-3">
                    <div className="min-w-0"><p className="font-semibold">{item.name}</p><p className="text-xs text-muted-foreground">Invite code: <span className="font-mono font-bold">{item.invite_code}</span></p></div>
                    <div className="flex shrink-0 gap-1">
                      <Button size="sm" variant="ghost" disabled={classBusy} onClick={() => void viewRoster(item.id)}>Students</Button>
                      <Button size="sm" variant="ghost" onClick={() => {
                        void navigator.clipboard.writeText(item.invite_code).then(() => toast({ title: "Class code copied" })).catch(() => toast({ title: "Copy failed", variant: "destructive" }));
                      }}>Copy code</Button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {rosterClassId && (
              <div className="space-y-2 rounded-xl border p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold">Enrolled students ({roster.length})</p>
                  <Button size="sm" variant="ghost" onClick={() => setRosterClassId(null)}>Close</Button>
                </div>
                {roster.length ? roster.map(member => (
                  <div key={member.student_id} className="flex items-center justify-between border-t py-2 text-sm">
                    <span>{member.display_name || "Student"}</span>
                    <span className="text-xs text-muted-foreground">{new Date(member.joined_at).toLocaleDateString()}</span>
                  </div>
                )) : <p className="text-sm text-muted-foreground">No students have joined yet.</p>}
              </div>
            )}
            {joinedClasses.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Classes you joined</p>
                {joinedClasses.map(item => <div key={item.id} className="rounded-xl border p-3 text-sm font-medium">{item.name}</div>)}
              </div>
            )}
          </CardContent>
        </Card>
\n        <Card className="rounded-2xl">
          <CardHeader>
            <div className="flex items-center justify-between gap-3">
              <div>
                <CardTitle className="flex items-center gap-2"><ClipboardList className="h-5 w-5 text-primary" /> Your assignments</CardTitle>
                <CardDescription>Track student attempts and submitted scores. Only you can see this teacher report.</CardDescription>
              </div>
              <Button size="sm" variant="outline" disabled={assignmentsBusy} onClick={() => void loadTeacherAssignments()}>
                {assignmentsBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Refresh"}
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {teacherAssignments.length === 0 ? (
              <p className="text-sm text-muted-foreground">{assignmentsBusy ? "Loading assignments..." : "Your assigned exams will appear here after you create them."}</p>
            ) : teacherAssignments.map(assignment => (
              <div key={assignment.id} className="space-y-3 rounded-xl border p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold">{assignment.title || assignment.subject}</p>
                    <p className="text-xs text-muted-foreground">{assignment.subject} · Code <span className="font-mono font-semibold">{assignment.room_code}</span></p>
                    <p className="text-xs text-muted-foreground">Deadline: {new Date(assignment.assignment_deadline).toLocaleString()}</p>
                  </div>
                  <div className="text-right text-xs">
                    <p className="font-semibold">{assignment.submitted_count}/{assignment.attempt_count} submitted</p>
                    <p className="text-muted-foreground">{assignment.num_questions} questions</p>
                  </div>
                </div>
                {assignment.attempts.length > 0 ? (
                  <div className="divide-y rounded-lg border">
                    {assignment.attempts.map(attempt => (
                      <div key={attempt.user_id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                        <div className="min-w-0">
                          <p className="truncate font-medium">{attempt.display_name}</p>
                          <p className="text-xs capitalize text-muted-foreground">{attempt.status.replaceAll("_", " ")}</p>
                        </div>
                        <div className="shrink-0 text-right">
                          {attempt.status === "submitted" || attempt.status === "expired" ? (
                            <p className="font-semibold tabular-nums">{attempt.score ?? 0}/{attempt.total_questions * 10}</p>
                          ) : (
                            <p className="text-xs text-muted-foreground">Score pending</p>
                          )}
                          {attempt.submitted_at && <p className="text-xs text-muted-foreground">{new Date(attempt.submitted_at).toLocaleString()}</p>}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : <p className="text-xs text-muted-foreground">No students have started this assignment yet.</p>}
              </div>
            ))}
          </CardContent>
        </Card>

        {created ? (
          <Card className="overflow-hidden rounded-2xl border-primary/30">
            <CardHeader>
              <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-full bg-primary/10 text-primary"><Check className="h-6 w-6" /></div>
              <CardTitle>Assignment created</CardTitle>
              <CardDescription>{created.count} questions · Deadline {created.deadline}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-xl border bg-muted/40 p-4 text-center">
                <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Student access code</p>
                <p className="mt-2 text-3xl font-black tracking-[0.2em]">{created.code}</p>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <Button onClick={copyShare} className="h-11"><Copy className="mr-2 h-4 w-4" /> Copy student link</Button>
                <Button variant="outline" className="h-11" onClick={() => {
                  const text = `You have a ROCKCBT assignment. Open ${shareUrl} and use code ${created.code}.`;
                  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
                }}><Share2 className="mr-2 h-4 w-4" /> Share on WhatsApp</Button>
              </div>
              <Alert><AlertDescription>Keep the answer key private. Students can use the link or enter the code from the Assigned Quiz page.</AlertDescription></Alert>
              <Button variant="ghost" className="w-full" onClick={() => {
                setCreated(null);
                setTitle("");
              }}>Create another assignment</Button>
            </CardContent>
          </Card>
        ) : (
          <Card className="rounded-2xl">
            <CardHeader>
              <CardTitle>Build your assignment</CardTitle>
              <CardDescription>Generate original questions with AI or fetch past questions from SdashAPI. Review the questions before creating the exam.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="space-y-2">
                <Label htmlFor="assignment-title">Assignment title</Label>
                <Input id="assignment-title" value={title} onChange={e => setTitle(e.target.value)} maxLength={120} placeholder="e.g. Biology revision test - Week 3" className="h-11" />
              </div>
              <div className="space-y-3">
                <Label>Question source</Label>
                <div className="grid gap-2 sm:grid-cols-2">
                  <Button type="button" variant={questionSource === "sdashapi" ? "default" : "outline"} className="h-auto min-h-12 justify-start whitespace-normal py-3 text-left" onClick={() => { setQuestionSource("sdashapi"); setPreviewQuestions([]); setPreviewToken(""); }}><BookOpenCheck className="mr-2 h-4 w-4 shrink-0" /> SdashAPI past questions</Button>
                  <Button type="button" variant={questionSource === "ai" ? "default" : "outline"} className="h-auto min-h-12 justify-start whitespace-normal py-3 text-left" onClick={() => { setQuestionSource("ai"); setPreviewQuestions([]); setPreviewToken(""); }}><ClipboardList className="mr-2 h-4 w-4 shrink-0" /> Generate with AI</Button>
                </div>
                {questionSource === "ai" && <div className="space-y-2"><Label htmlFor="assignment-topic">Topic or area to cover</Label><Input id="assignment-topic" value={topic} onChange={e => { setTopic(e.target.value); setPreviewQuestions([]); setPreviewToken(""); }} maxLength={300} placeholder="e.g. Cell structure, photosynthesis and transport in plants" className="h-11" /><p className="text-xs text-muted-foreground">AI creates original questions for the selected subject, examination and year.</p></div>}
                {questionSource === "sdashapi" && <p className="text-xs text-muted-foreground">{providerCatalogLoading ? "Loading the live SdashAPI examination, year and subject catalogue..." : providerCatalog.length ? "Choices below come directly from the active SdashAPI catalogue. Exact subject/year coverage is confirmed when questions are fetched." : providerCatalogError || "SdashAPI catalogue is not available."}</p>}
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label>Examination</Label>
                  <Select value={board} onValueChange={v => {
                    if (["JAMB", "WAEC", "NECO"].includes(v)) {
                      const nextBoard = v as ExamBoard;
                      setBoard(nextBoard);
                      if (questionSource === "sdashapi") {
                        const latestYear = [...new Set(providerCatalog.filter(item => item.examination === nextBoard).map(item => item.year))].sort((a, b) => b - a)[0];
                        if (latestYear) setYear(String(latestYear));
                      }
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
                  <Select value={year} onValueChange={v => { setYear(v); setPreviewQuestions([]); setPreviewToken(""); }}>
                    <SelectTrigger className="h-11"><SelectValue /></SelectTrigger>
                    <SelectContent>{years.map(y => <SelectItem key={y} value={y}>{y}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-2">
                <Label>Subject</Label>
                <Select value={subject} onValueChange={v => { setSubject(v); setPreviewQuestions([]); setPreviewToken(""); }}>
                  <SelectTrigger className="h-11"><SelectValue placeholder="Choose a subject" /></SelectTrigger>
                  <SelectContent>{(questionSource === "sdashapi" ? [...new Map(availableProviderSubjects.map(item => [item.subject, { id: item.subject, name: item.name || item.subject }])).values()] : SUBJECTS).map(item => <SelectItem key={item.id} value={item.name}>{item.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-3 rounded-xl border p-3">
                <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
                  <div className="space-y-1">
                    <Label htmlFor="assignment-count">Number of questions</Label>
                    <Input id="assignment-count" type="number" min="1" max="100" value={questionCount} onChange={e => { setQuestionCount(e.target.value); setPreviewQuestions([]); setPreviewToken(""); }} className="h-11" />
                  </div>
                  <Button type="button" variant="outline" className="h-11" onClick={previewAssignmentQuestions} disabled={previewing || !subject || (questionSource === "ai" && !topic.trim()) || (questionSource === "sdashapi" && (providerCatalogLoading || !providerSubjectSlug))}>
                    {previewing ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Preparing preview...</> : "Generate / fetch preview"}
                  </Button>
                </div>
                {previewQuestions.length > 0 && (
                  <div className="space-y-3">
                    <Alert><AlertDescription>{previewQuestions.length} questions loaded. Review the set below before creating the assignment.</AlertDescription></Alert>
                    <div className="max-h-[560px] space-y-3 overflow-y-auto pr-1">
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
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-2">
                  <Label htmlFor="assignment-duration">Minutes per student</Label>
                  <Input id="assignment-duration" type="number" min="1" max="1440" value={durationMinutes} onChange={e => setDurationMinutes(e.target.value)} className="h-11" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="assignment-capacity">Student limit</Label>
                  <Input id="assignment-capacity" type="number" min="2" max="1000" value={capacity} onChange={e => setCapacity(e.target.value)} className="h-11" />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="assignment-deadline">Submission deadline</Label>
                <Input id="assignment-deadline" type="datetime-local" min={localDateTime(new Date())} value={deadline} onChange={e => setDeadline(e.target.value)} className="h-11" />
                <p className="text-xs text-muted-foreground">Students can start any time before this deadline. Their individual timer begins when they start.</p>
              </div>
              <div className="space-y-2">
                <Label>Who can take this assignment?</Label>
                <Select value={selectedClass} onValueChange={setSelectedClass}>
                  <SelectTrigger className="h-11"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="open">Anyone with the assignment link</SelectItem>
                    {ownedClasses.map(item => <SelectItem key={item.id} value={item.id}>{item.name} (my class)</SelectItem>)}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">{selectedClass === "open" ? "Students with the link can join before the deadline." : "Only students enrolled in the selected class can start this exam."}</p>
              </div>
              <Button className="h-12 w-full" onClick={createAssignment} disabled={creating || previewQuestions.length !== Number(questionCount) || (questionSource === "sdashapi" && !previewToken)}>
                {creating ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Creating assignment...</> : <><CalendarClock className="mr-2 h-4 w-4" /> Create assignment</>}
              </Button>
            </CardContent>
          </Card>
        )}
      </main>
    </div>
  );
};

export default AssignedQuiz;
