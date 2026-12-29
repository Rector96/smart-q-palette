import { useState } from "react";
import { CalendarDays, ChevronDown, Clock3, FileText, History, Play, Trash2, Trophy, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";

export interface LiveQuizHostHistoryParticipant {
  user_id: string;
  display_name: string;
  score: number;
}

export interface LiveQuizHostHistoryRoom {
  id: string;
  room_code: string;
  subject: string;
  quiz_type: "examination" | "general";
  examination: string | null;
  exam_year: number | null;
  num_questions: number;
  created_at: string;
  ended_at: string | null;
  status: "waiting" | "live" | "paused" | "ended";
  participant_count: number;
  can_delete: boolean;
  participants: LiveQuizHostHistoryParticipant[];
}

interface Props {
  history: LiveQuizHostHistoryRoom[];
  loading: boolean;
  error: string;
  deletingRoomId: string | null;
  onRetry: () => void;
  onOpenReport: (roomCode: string) => void;
  onDelete: (roomId: string) => Promise<boolean>;
}

const formatDate = (value: string | null) => {
  if (!value) return "Date unavailable";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date);
};

const getExamLabel = (room: LiveQuizHostHistoryRoom) =>
  room.quiz_type === "examination"
    ? [room.examination, room.exam_year].filter(Boolean).join(" ")
    : "General quiz";

const statusLabel = (status: LiveQuizHostHistoryRoom["status"]) => {
  if (status === "waiting") return "Waiting to start";
  if (status === "paused") return "Paused";
  if (status === "live") return "In progress";
  return "Completed";
};

const LiveQuizHostHistory = ({
  history,
  loading,
  error,
  deletingRoomId,
  onRetry,
  onOpenReport,
  onDelete,
}: Props) => {
  const [roomPendingDelete, setRoomPendingDelete] = useState<LiveQuizHostHistoryRoom | null>(null);
  const [deleteError, setDeleteError] = useState("");

  const requestDelete = async () => {
    if (!roomPendingDelete || deletingRoomId) return;
    setDeleteError("");
    const deleted = await onDelete(roomPendingDelete.id);
    if (deleted) setRoomPendingDelete(null);
    else setDeleteError("The quiz was not deleted. Close this message and try again.");
  };

  const ongoing = history.filter((room) => room.status !== "ended");
  const completed = history.filter((room) => room.status === "ended");

  const renderRoom = (room: LiveQuizHostHistoryRoom) => (
    <li key={room.id}>
      <article className="min-w-0 rounded-2xl border border-border/70 bg-background p-3 sm:p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h4 className="break-words font-extrabold text-foreground">{room.subject}</h4>
            <p className="mt-1 text-xs font-semibold text-primary">{getExamLabel(room)}</p>
            <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
              <CalendarDays aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
              <time dateTime={room.ended_at || room.created_at}>{formatDate(room.ended_at || room.created_at)}</time>
              <span aria-hidden="true">·</span>
              <span>{room.num_questions} questions</span>
              <span aria-hidden="true">·</span>
              <span>{statusLabel(room.status)}</span>
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1.5 text-xs font-bold text-primary">
            <Users aria-hidden="true" className="h-3.5 w-3.5" />
            {room.participant_count} {room.participant_count === 1 ? "learner" : "learners"}
          </div>
        </div>

        {room.status === "ended" && room.participants.length > 0 && (
          <details className="group mt-3 border-t border-border/70 pt-2">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold text-foreground [&::-webkit-details-marker]:hidden">
              <span>Review learner scores</span>
              <ChevronDown aria-hidden="true" className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
            </summary>
            <ol className="mt-1 divide-y divide-border/70">
              {room.participants.map((participant, index) => (
                <li key={participant.user_id} className="flex min-w-0 items-center gap-3 py-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted text-xs font-bold text-muted-foreground">
                    {index === 0 ? <Trophy aria-label="Top score" className="h-4 w-4 text-amber-600" /> : index + 1}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{participant.display_name}</span>
                  <span className="shrink-0 text-sm font-extrabold tabular-nums text-primary">{participant.score} pts</span>
                </li>
              ))}
            </ol>
          </details>
        )}

        <div className="mt-3 flex flex-col gap-2 border-t border-border/70 pt-3 sm:flex-row">
          <Button
            type="button"
            variant={room.status === "ended" ? "outline" : "default"}
            className="min-h-11 w-full rounded-xl font-semibold sm:w-auto"
            onClick={() => onOpenReport(room.room_code)}
          >
            {room.status === "ended" ? (
              <><FileText aria-hidden="true" className="mr-2 h-4 w-4" />Open full topic report</>
            ) : (
              <><Play aria-hidden="true" className="mr-2 h-4 w-4" />Resume quiz</>
            )}
          </Button>
          {room.status === "ended" && room.can_delete && (
            <Button
              type="button"
              variant="ghost"
              className="min-h-11 w-full rounded-xl text-destructive hover:bg-destructive/10 hover:text-destructive sm:ml-auto sm:w-auto"
              onClick={() => setRoomPendingDelete(room)}
              disabled={deletingRoomId === room.id}
            >
              <Trash2 aria-hidden="true" className="mr-2 h-4 w-4" />
              {deletingRoomId === room.id ? "Deleting…" : "Delete quiz"}
            </Button>
          )}
        </div>
      </article>
    </li>
  );

  return (
  <section aria-labelledby="live-quiz-host-history-title" className="mx-auto w-full max-w-3xl rounded-3xl border border-primary/10 bg-card p-4 shadow-sm sm:p-6">
    <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div className="flex min-w-0 items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <History aria-hidden="true" className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <h2 id="live-quiz-host-history-title" className="text-lg font-extrabold tracking-tight sm:text-xl">Quiz history &amp; reports</h2>
          <p className="mt-1 text-sm leading-5 text-muted-foreground">
            Resume open rooms, review recent results, and manage saved quiz history.
          </p>
        </div>
      </div>
      {!loading && (
        <Button type="button" variant="outline" className="min-h-10 shrink-0 rounded-xl" onClick={onRetry}>
          Refresh
        </Button>
      )}
    </header>

    {loading ? (
      <p className="rounded-2xl bg-muted/50 p-4 text-sm text-muted-foreground" role="status">Loading your past quizzes…</p>
    ) : error ? (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-destructive/20 bg-destructive/5 p-4" role="alert">
        <p className="min-w-0 flex-1 text-sm text-destructive">{error}</p>
        <Button type="button" variant="outline" className="min-h-10 rounded-xl" onClick={onRetry}>Try again</Button>
      </div>
    ) : history.length === 0 ? (
      <div className="rounded-2xl bg-muted/40 px-4 py-8 text-center">
        <Users aria-hidden="true" className="mx-auto h-7 w-7 text-muted-foreground" />
        <h3 className="mt-3 font-bold">No hosted quizzes to show</h3>
        <p className="mt-1 text-sm text-muted-foreground">Rooms you host will appear here while open and after they finish.</p>
      </div>
    ) : (
      <div className="space-y-6">
        {ongoing.length > 0 && (
          <section aria-labelledby="open-hosted-quizzes-title">
            <h3 id="open-hosted-quizzes-title" className="mb-3 flex items-center gap-2 text-sm font-extrabold uppercase tracking-wide text-foreground">
              <Clock3 aria-hidden="true" className="h-4 w-4 text-primary" />Upcoming and active
            </h3>
            <ol className="space-y-3">{ongoing.map(renderRoom)}</ol>
          </section>
        )}
        {completed.length > 0 && (
          <section aria-labelledby="completed-hosted-quizzes-title">
            <h3 id="completed-hosted-quizzes-title" className="mb-3 text-sm font-extrabold uppercase tracking-wide text-foreground">Completed quizzes</h3>
            <ol className="space-y-3">{completed.map(renderRoom)}</ol>
          </section>
        )}
      </div>
    )}

    <AlertDialog open={Boolean(roomPendingDelete)} onOpenChange={(open) => {
      if (!open && !deletingRoomId) {
        setRoomPendingDelete(null);
        setDeleteError("");
      }
    }}>
      <AlertDialogContent className="max-w-md rounded-2xl">
        <AlertDialogHeader>
          <AlertDialogTitle>Permanently delete this quiz?</AlertDialogTitle>
          <AlertDialogDescription>
            This removes the completed quiz and its saved participant scores, answers, and topic report. This cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {deleteError && <p className="text-sm text-destructive" role="alert">{deleteError}</p>}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={Boolean(deletingRoomId)}>Keep quiz</AlertDialogCancel>
          <AlertDialogAction
            disabled={Boolean(deletingRoomId)}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            onClick={(event) => {
              event.preventDefault();
              void requestDelete();
            }}
          >
            {deletingRoomId ? "Deleting…" : "Delete permanently"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </section>
  );
};

export default LiveQuizHostHistory;
