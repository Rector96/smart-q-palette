import { useMemo, useState } from "react";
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
import { ArrowLeft, BookOpenCheck, CalendarClock, Check, Copy, Loader2, Share2, Users } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

type ExamBoard = "JAMB" | "WAEC" | "NECO";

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
  const [durationMinutes, setDurationMinutes] = useState("30");
  const [deadline, setDeadline] = useState(() => localDateTime(new Date(Date.now() + 24 * 60 * 60 * 1000)));
  const [capacity, setCapacity] = useState("100");
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<{ code: string; deadline: string; count: number } | null>(null);
  const years = useMemo(() => Array.from({ length: new Date().getFullYear() - 1999 + 1 }, (_, i) => String(new Date().getFullYear() - i)), []);

  const createAssignment = async () => {
    const count = Number(questionCount);
    const duration = Number(durationMinutes);
    const maxParticipants = Number(capacity);
    const deadlineDate = new Date(deadline);
    if (!title.trim() || !subject) {
      toast({ title: "Add an assignment title and choose a subject.", variant: "destructive" });
      return;
    }
    if (!Number.isInteger(count) || count < 1 || count > 100 ||
        !Number.isInteger(duration) || duration < 1 || duration > 1440 ||
        !Number.isInteger(maxParticipants) || maxParticipants < 2 || maxParticipants > 1000 ||
        Number.isNaN(deadlineDate.getTime()) || deadlineDate.getTime() <= Date.now()) {
      toast({ title: "Check the question count, duration, participant limit and deadline.", variant: "destructive" });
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
          allow_late_join: true,
          quiz_type: "examination",
          examination: board,
          exam_year: Number(year),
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
              <CardTitle>Exam settings</CardTitle>
              <CardDescription>Questions are selected from the published ROCKCBT question bank.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="space-y-2">
                <Label htmlFor="assignment-title">Assignment title</Label>
                <Input id="assignment-title" value={title} onChange={e => setTitle(e.target.value)} maxLength={120} placeholder="e.g. Biology revision test - Week 3" className="h-11" />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label>Examination</Label>
                  <Select value={board} onValueChange={v => { if (["JAMB", "WAEC", "NECO"].includes(v)) setBoard(v as ExamBoard); }}>
                    <SelectTrigger className="h-11"><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="JAMB">JAMB</SelectItem><SelectItem value="WAEC">WAEC</SelectItem><SelectItem value="NECO">NECO</SelectItem></SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Exam year</Label>
                  <Select value={year} onValueChange={setYear}>
                    <SelectTrigger className="h-11"><SelectValue /></SelectTrigger>
                    <SelectContent>{years.map(y => <SelectItem key={y} value={y}>{y}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-2">
                <Label>Subject</Label>
                <Select value={subject} onValueChange={setSubject}>
                  <SelectTrigger className="h-11"><SelectValue placeholder="Choose a subject" /></SelectTrigger>
                  <SelectContent>{SUBJECTS.map(item => <SelectItem key={item.id} value={item.name}>{item.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-2">
                  <Label htmlFor="assignment-count">Questions</Label>
                  <Input id="assignment-count" type="number" min="1" max="100" value={questionCount} onChange={e => setQuestionCount(e.target.value)} className="h-11" />
                </div>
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
              <Alert><AlertDescription className="flex gap-2"><Users className="mt-0.5 h-4 w-4 shrink-0" /> Anyone with the link can join this assignment until its deadline. Class-restricted assignments are coming later.</AlertDescription></Alert>
              <Button className="h-12 w-full" onClick={createAssignment} disabled={creating}>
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
