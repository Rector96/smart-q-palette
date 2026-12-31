import { useState, useEffect, useCallback, useRef } from "react";
import { createPortal } from "react-dom";
import { useParams, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Users, Copy, Share2, Play, Trophy, Clock, AlertTriangle, Crown, CheckCircle2, XCircle, ArrowLeft } from "lucide-react";
import ScientificCalculator from "@/components/ScientificCalculator";
import { useToast } from "@/hooks/use-toast";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { motion, AnimatePresence } from "framer-motion";
import { cn } from "@/lib/utils";
import { mergeQuizAnswers, parsePendingQuizAnswers, removeSyncedQuizAnswer } from "@/lib/quiz-answer-recovery";
import QuizResultMobileShare from "@/components/QuizResultMobileShare";
import LiveQuizTopicReport from "@/components/LiveQuizTopicReport";
import LiveQuizHostAnalytics from "@/components/LiveQuizHostAnalytics";
import PageLoader from "@/components/PageLoader";
import {
  buildLiveQuizStudentTopicStats,
  type LiveQuizHostAnalytics as HostAnalytics,
  type LiveQuizTopicStats,
} from "../../supabase/functions/_shared/live-quiz-analytics";
import type { LiveQuizRosterParticipant } from "../../supabase/functions/_shared/live-quiz-roster";
import "./QuizRoom.css";

type Participant = LiveQuizRosterParticipant;

interface QuizQuestion {
  id: string;
  question_text: string;
  passage?: string | null;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  option_e?: string | null;
  diagram_url?: string | null;
  topic?: string | null;
  correct_answer?: string;
  explanation?: string;
  exam_hint?: string;
}

interface QuizRoomState {
  id: string;
  room_code: string;
  subject: string;
  quiz_type: "general" | "examination";
  examination: string | null;
  exam_year: number | null;
  status: string;
  current_question_index: number;
  question_started_at: string | null;
  time_per_question: number;
  duration_seconds: number;
  started_at: string | null;
  ended_at: string | null;
  paused_duration_remaining_seconds: number | null;
  host_participates: boolean;
  questions: QuizQuestion[];
}

interface PrivateAnswer {
  selected_option?: string | null;
  correct_answer?: string;
  explanation?: string | null;
  exam_hint?: string | null;
}

interface QuizResultStats {
  correct: number;
  total: number;
  secondsUsed: number;
  weakestTopic: { topic: string; accuracy: number } | null;
  topics: LiveQuizTopicStats[];
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isQuizQuestion = (value: unknown): value is QuizQuestion => {
  if (!isRecord(value)) return false;
  return ["id", "question_text", "option_a", "option_b", "option_c", "option_d"]
    .every((key) => typeof value[key] === "string") &&
    (value.topic === undefined || value.topic === null || typeof value.topic === "string") &&
    (value.passage === undefined || value.passage === null || typeof value.passage === "string");
};

const isLiveQuizTopicStats = (value: unknown): value is LiveQuizTopicStats => {
  if (!isRecord(value) ||
      typeof value.topic !== "string" ||
      typeof value.correct !== "number" || !Number.isInteger(value.correct) ||
      typeof value.total !== "number" || !Number.isInteger(value.total) ||
      typeof value.answered !== "number" || !Number.isInteger(value.answered) ||
      typeof value.accuracy !== "number" || !Number.isInteger(value.accuracy) ||
      value.correct < 0 || value.total < 0 || value.answered < 0 ||
      value.correct > value.answered || value.answered > value.total ||
      value.accuracy < 0 || value.accuracy > 100 ||
      (value.participants !== undefined &&
        (typeof value.participants !== "number" || !Number.isInteger(value.participants) || value.participants < 0))) {
    return false;
  }
  return true;
};

const isLiveQuizQuestionReview = (value: unknown): value is HostAnalytics["participants"][number]["question_review"][number] => {
  if (!isRecord(value) ||
      typeof value.question_index !== "number" || !Number.isInteger(value.question_index) ||
      typeof value.topic !== "string" ||
      typeof value.question_text !== "string" ||
      !isRecord(value.options) ||
      !Object.values(value.options).every((option) => typeof option === "string") ||
      (value.passage !== null && typeof value.passage !== "string") ||
      (value.diagram_url !== null && typeof value.diagram_url !== "string") ||
      (value.selected_option !== null && typeof value.selected_option !== "string") ||
      (value.correct_answer !== null && typeof value.correct_answer !== "string") ||
      typeof value.is_correct !== "boolean" ||
      typeof value.answered !== "boolean" ||
      (value.explanation !== null && typeof value.explanation !== "string") ||
      (value.exam_hint !== null && typeof value.exam_hint !== "string")) return false;
  return true;
};

const parseLiveQuizHostAnalytics = (value: unknown): HostAnalytics | null => {
  if (!isRecord(value) || !Array.isArray(value.participants) || !Array.isArray(value.topics)) return null;
  if (!value.topics.every(isLiveQuizTopicStats)) return null;
  const participants: HostAnalytics["participants"] = [];
  for (const candidate of value.participants) {
    if (!isRecord(candidate) ||
        typeof candidate.user_id !== "string" ||
        typeof candidate.display_name !== "string" ||
        typeof candidate.score !== "number" || !Number.isInteger(candidate.score) ||
        typeof candidate.correct !== "number" || !Number.isInteger(candidate.correct) ||
        typeof candidate.incorrect !== "number" || !Number.isInteger(candidate.incorrect) ||
        typeof candidate.total !== "number" || !Number.isInteger(candidate.total) ||
        typeof candidate.answered !== "number" || !Number.isInteger(candidate.answered) ||
        typeof candidate.unanswered !== "number" || !Number.isInteger(candidate.unanswered) ||
        typeof candidate.accuracy !== "number" || !Number.isInteger(candidate.accuracy) ||
        (candidate.time_used_seconds !== null &&
          (typeof candidate.time_used_seconds !== "number" ||
            !Number.isInteger(candidate.time_used_seconds) ||
            candidate.time_used_seconds < 0)) ||
        candidate.score < 0 || candidate.correct < 0 || candidate.incorrect < 0 ||
        candidate.total < 0 || candidate.unanswered < 0 ||
        candidate.answered < 0 || candidate.correct > candidate.answered ||
        candidate.incorrect !== candidate.answered - candidate.correct ||
        candidate.unanswered !== candidate.total - candidate.answered ||
        candidate.answered > candidate.total || candidate.accuracy < 0 ||
        candidate.accuracy > 100 ||
        !Array.isArray(candidate.topics) ||
        !candidate.topics.every(isLiveQuizTopicStats) ||
        !Array.isArray(candidate.question_review) ||
        !candidate.question_review.every(isLiveQuizQuestionReview)) return null;
    participants.push({
      user_id: candidate.user_id,
      display_name: candidate.display_name,
      score: candidate.score,
      correct: candidate.correct,
      incorrect: candidate.incorrect,
      total: candidate.total,
      answered: candidate.answered,
      unanswered: candidate.unanswered,
      accuracy: candidate.accuracy,
      time_used_seconds: candidate.time_used_seconds,
      topics: candidate.topics,
      question_review: candidate.question_review,
    });
  }
  return { participants, topics: value.topics };
};

const parseQuizRoom = (value: unknown): QuizRoomState | null => {
  if (!isRecord(value) || !Array.isArray(value.questions) || !value.questions.every(isQuizQuestion)) return null;
  if (
    typeof value.id !== "string" ||
    typeof value.room_code !== "string" ||
    typeof value.subject !== "string" ||
    typeof value.status !== "string" ||
    typeof value.current_question_index !== "number" ||
    typeof value.time_per_question !== "number" ||
    typeof value.duration_seconds !== "number"
  ) return null;
  return {
    id: value.id,
    room_code: value.room_code,
    subject: value.subject,
    quiz_type: value.quiz_type === "examination" ? "examination" : "general",
    examination: typeof value.examination === "string" ? value.examination : null,
    exam_year: typeof value.exam_year === "number" ? value.exam_year : null,
    status: value.status,
    current_question_index: value.current_question_index,
    question_started_at: typeof value.question_started_at === "string" ? value.question_started_at : null,
    time_per_question: value.time_per_question,
    duration_seconds: value.duration_seconds,
    started_at: typeof value.started_at === "string" ? value.started_at : null,
    ended_at: typeof value.ended_at === "string" ? value.ended_at : null,
    paused_duration_remaining_seconds: typeof value.paused_duration_remaining_seconds === "number" ? value.paused_duration_remaining_seconds : null,
    host_participates: value.host_participates === true,
    questions: value.questions,
  };
};

const parsePrivateAnswer = (value: unknown): PrivateAnswer | null => {
  if (!isRecord(value)) return null;
  return {
    selected_option: typeof value.selected_option === "string" ? value.selected_option : null,
    correct_answer: typeof value.correct_answer === "string" ? value.correct_answer : undefined,
    explanation: typeof value.explanation === "string" ? value.explanation : null,
    exam_hint: typeof value.exam_hint === "string" ? value.exam_hint : null,
  };
};

const errorMessage = (error: unknown, fallback: string) =>
  error instanceof Error ? error.message : fallback;

const getFunctionErrorMessage = async (error: unknown, fallback: string): Promise<string> => {
  if (isRecord(error) && isRecord(error.context) && typeof error.context.json === "function") {
    try {
      const payload = await error.context.json();
      if (isRecord(payload) && typeof payload.error === "string" && payload.error.trim()) return payload.error;
    } catch {
      // Use the SDK message if the response body is unavailable.
    }
  }
  return errorMessage(error, fallback);
};

type PendingQuizAnswers = Record<number, string | null>;

const quizAnswerStorageKey = (roomId: string, userId: string) => `rockcbt:live-quiz-answers:${roomId}:${userId}`;

const readPendingQuizAnswers = (roomId: string, userId: string): PendingQuizAnswers => {
  try {
    return parsePendingQuizAnswers(localStorage.getItem(quizAnswerStorageKey(roomId, userId)));
  } catch {
    return {};
  }
};

const writePendingQuizAnswers = (roomId: string, userId: string, answers: PendingQuizAnswers) => {
  try {
    const key = quizAnswerStorageKey(roomId, userId);
    if (Object.keys(answers).length) localStorage.setItem(key, JSON.stringify(answers));
    else localStorage.removeItem(key);
  } catch (error) {
    console.warn("[Live Quiz] Could not persist answer recovery data:", error);
  }
};

interface RoomEndConfirmationProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  ending: boolean;
}

const RoomEndConfirmation = ({ open, onOpenChange, onConfirm, ending }: RoomEndConfirmationProps) => (
  <AlertDialog open={open} onOpenChange={(nextOpen) => !ending && onOpenChange(nextOpen)}>
    <AlertDialogContent className="w-[calc(100%-2rem)] max-w-md rounded-2xl">
      <AlertDialogHeader>
        <AlertDialogTitle>End this quiz for everyone?</AlertDialogTitle>
        <AlertDialogDescription>
          This ends the room now and finalizes the current scores. Players will no longer be able to answer.
        </AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel disabled={ending}>Keep quiz live</AlertDialogCancel>
        <AlertDialogAction disabled={ending} onClick={onConfirm} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
          {ending ? "Ending quiz..." : "End quiz now"}
        </AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
);

const MOTIVATIONAL = [
  "🔥 You're on fire!",
  "🎯 Keep going!",
  "💪 Stay focused!",
  "⚡ Quick reflexes!",
  "🧠 Smart thinking!",
];

const QuizRoom = () => {
  const { roomCode } = useParams<{ roomCode: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();

  const [room, setRoom] = useState<QuizRoomState | null>(null);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [loading, setLoading] = useState(true);
  const [isHost, setIsHost] = useState(false);
  const [isParticipant, setIsParticipant] = useState(false);
  const [answerSyncState, setAnswerSyncState] = useState<"synced" | "saving" | "pending">("synced");
  const pendingAnswerSyncRef = useRef(false);
  const answerSaveInFlightRef = useRef<Set<number>>(new Set());
  const syncingPendingAnswersRef = useRef(false);
  const [copied, setCopied] = useState(false);
  const [isAdvancing, setIsAdvancing] = useState(false);
  const [advanceCommitted, setAdvanceCommitted] = useState(false);
  const [revealUntil, setRevealUntil] = useState(0);
  const [clockNow, setClockNow] = useState(Date.now());

  // Quiz state
  const [currentQ, setCurrentQ] = useState(0);
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [answered, setAnswered] = useState(false);
  const [answersByQuestion, setAnswersByQuestion] = useState<Record<number, string | null>>({});
  const [hasSubmitted, setHasSubmitted] = useState(false);
  const [hasLeft, setHasLeft] = useState(false);
  const [leavingQuiz, setLeavingQuiz] = useState(false);
  const [endingRoom, setEndingRoom] = useState(false);
  const [submittingQuiz, setSubmittingQuiz] = useState(false);
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const [showEndConfirm, setShowEndConfirm] = useState(false);
  const [showParticipantPaywall, setShowParticipantPaywall] = useState(false);
  const [timeLeft, setTimeLeft] = useState(0);
  const [timerWarning, setTimerWarning] = useState<"one-minute" | "thirty-seconds" | "ten-seconds" | null>(null);
  const [passageFontSize, setPassageFontSize] = useState(16);
  const [showResult, setShowResult] = useState(false);
  const [privateAnswer, setPrivateAnswer] = useState<PrivateAnswer | null>(null);
  const [quizEnded, setQuizEnded] = useState(false);
  const [tabWarning, setTabWarning] = useState(false);
  const [quizResultStats, setQuizResultStats] = useState<QuizResultStats | null>(null);
  const [hostOnlyResults, setHostOnlyResults] = useState(false);
  const [hostAnalytics, setHostAnalytics] = useState<HostAnalytics | null>(null);
  const [hostAnalyticsError, setHostAnalyticsError] = useState("");
  const [resultStatsLoading, setResultStatsLoading] = useState(true);
  const [resultStatsError, setResultStatsError] = useState("");
  const [resultProfileName, setResultProfileName] = useState("");
  const [resultReferralCode, setResultReferralCode] = useState("");
  const loadedResultsRoom = useRef<string | null>(null);
  const previousSubmittedCount = useRef<number | null>(null);
  const expiryHandledRoom = useRef<string | null>(null);
  const timerWarningsShown = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!revealUntil) return;
    const tick = () => setClockNow(Date.now());
    tick();
    const interval = setInterval(tick, 100);
    return () => clearInterval(interval);
  }, [revealUntil]);

  useEffect(() => {
    setRevealUntil(0);
    setAdvanceCommitted(false);
  }, [currentQ]);

  const revealRemaining = Math.max(0, Math.ceil((revealUntil - clockNow) / 1000));

  // Load the sanitized room state from the trusted Live Quiz backend.
  const refreshRoom = useCallback(async () => {
    if (!roomCode || !user) return;
    const { data, error } = await supabase.functions.invoke("live-quiz", {
      body: { action: "get", room_code: roomCode },
    });
    if (error) throw error;
    if (data?.error) throw new Error(data.error);
    const nextRoom = parseQuizRoom(data?.room);
    if (!nextRoom) throw new Error("Quiz room not found.");
    setRoom(nextRoom);
    setIsHost(Boolean(data.is_host));
    setIsParticipant(Boolean(data.is_participant));
    setParticipants(data.participants || []);
    const savedAnswers = Array.isArray(data.my_answers)
      ? Object.fromEntries(data.my_answers.map((answer: { question_index: number; selected_option: string | null }) => [answer.question_index, answer.selected_option])) as Record<number, string | null>
      : {};
    const localPendingAnswers = data.is_participant ? readPendingQuizAnswers(nextRoom.id, user.id) : {};
    const mergedAnswers = mergeQuizAnswers(savedAnswers, localPendingAnswers);
    setAnswersByQuestion(mergedAnswers);
    if (data.is_participant) {
      const stillPending = Object.fromEntries(Object.entries(localPendingAnswers).filter(([index, option]) => savedAnswers[Number(index)] !== option));
      writePendingQuizAnswers(nextRoom.id, user.id, stillPending);
      pendingAnswerSyncRef.current = Object.keys(stillPending).length > 0;
      setAnswerSyncState(pendingAnswerSyncRef.current ? "pending" : "synced");
    }
    setHasSubmitted(Boolean(data.my_is_submitted));
    setHasLeft(Boolean(data.my_has_left));
    setPrivateAnswer(null);
    if (nextRoom.status === "ended") setQuizEnded(true);
    else setQuizEnded(false);
    if (nextRoom.status === "live") {
      const startedAt = nextRoom.started_at ? new Date(nextRoom.started_at).getTime() : Date.now();
      const elapsed = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
      setTimeLeft(Math.max(0, nextRoom.duration_seconds - elapsed));
      setShowResult(false);
    } else if (nextRoom.status === "paused") {
      setTimeLeft(Math.max(0, nextRoom.paused_duration_remaining_seconds ?? nextRoom.duration_seconds));
    }
    setLoading(false);
  }, [roomCode, user]);

  useEffect(() => {
    setSelectedOption(answersByQuestion[currentQ] ?? null);
    setAnswered(answersByQuestion[currentQ] !== undefined && answersByQuestion[currentQ] !== null);
    setShowResult(false);
    setPrivateAnswer(null);
  }, [currentQ, answersByQuestion]);

  useEffect(() => {
    if (!roomCode || !user) return;
    refreshRoom().catch((err: unknown) => {
      toast({ title: "Unable to load quiz", description: errorMessage(err, "Please try again."), variant: "destructive" });
      navigate("/live-quiz");
    });
  }, [roomCode, user, refreshRoom, navigate, toast]);
  const loadHostAnalytics = useCallback(async () => {
    const roomId = room?.id;
    if (!roomId || !isHost) return;
    const { data, error } = await supabase.functions.invoke("live-quiz", {
      body: { action: "results", room_id: roomId },
    });
    if (error) throw new Error(await getFunctionErrorMessage(error, "The host report could not be loaded."));
    if (data?.error) throw new Error(data.error);
    const report = parseLiveQuizHostAnalytics(data?.host_analytics);
    if (!report) throw new Error("The host performance report is unavailable. Please refresh to try again.");
    setHostAnalytics(report);
    setHostAnalyticsError("");
  }, [room?.id, isHost]);

  useEffect(() => {
    if (!isHost || room?.status !== "live") return;
    let active = true;
    setResultStatsLoading(true);
    loadHostAnalytics()
      .catch((error: unknown) => {
        if (active) setHostAnalyticsError(errorMessage(error, "The host report could not be loaded."));
      })
      .finally(() => {
        if (active) setResultStatsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isHost, room?.id, room?.status, loadHostAnalytics]);

  // Load participant data through the trusted endpoint, which masks unsubmitted scores.
  const participantRoomId = room?.id;
  const participantRoomCode = room?.room_code;
  const participantRoomStatus = room?.status;
  useEffect(() => {
    if (!participantRoomId || !participantRoomCode || participantRoomStatus === "ended") return;
    let active = true;
    let loadingParticipants = false;
    previousSubmittedCount.current = null;

    const loadParticipants = async () => {
      if (loadingParticipants) return;
      loadingParticipants = true;
      try {
        const { data, error } = await supabase.functions.invoke("live-quiz", {
          body: { action: "get", room_code: participantRoomCode },
        });
        if (error) {
          console.error("[Live Quiz] Participant refresh failed:", error);
          return;
        }
        if (data?.error) {
          console.error("[Live Quiz] Participant refresh failed:", data.error);
          return;
        }
        if (!Array.isArray(data?.participants) || !active) return;

        const nextParticipants = data.participants as Participant[];
        const submittedCount = nextParticipants.filter((participant) => participant.is_submitted).length;
        const previousCount = previousSubmittedCount.current;
        previousSubmittedCount.current = submittedCount;
        if (previousCount !== null && submittedCount > previousCount) {
          toast({ title: "A player submitted", description: "Their private report is now available." });
          if (isHost) {
            void loadHostAnalytics().catch((error: unknown) => {
              setHostAnalyticsError(errorMessage(error, "The host report could not be refreshed."));
            });
          }
        }
        setParticipants(nextParticipants);
      } catch (error) {
        console.error("[Live Quiz] Participant refresh failed:", error);
      } finally {
        loadingParticipants = false;
      }
    };
    loadParticipants();

    // The get rate limit allows 60 requests per minute; polling every 5 seconds stays below it.
    const participantPoll = setInterval(() => void loadParticipants(), 5000);
    const channel = supabase.channel(`room-${participantRoomId}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "quiz_rooms", filter: `id=eq.${participantRoomId}` }, () => {
        refreshRoom().catch((error: unknown) => {
          console.error("Could not refresh live quiz room:", error);
        });
      })
      .subscribe((status, error) => {
        console.info("[Live Quiz] Realtime channel status:", status, error ?? null);
      });

    return () => {
      active = false;
      clearInterval(participantPoll);
      supabase.removeChannel(channel);
    };
  }, [participantRoomId, participantRoomCode, participantRoomStatus, refreshRoom, isHost, loadHostAnalytics, toast]);

  useEffect(() => {
    if (!quizEnded || !room || !user || loadedResultsRoom.current === room.id) return;
    let active = true;
    setResultStatsLoading(true);
    setResultStatsError("");

  const loadResultDetails = async () => {
  const [resultsResponse, profileResult, referralResult] = await Promise.all([
    supabase.functions.invoke("live-quiz", {
      body: {
        action: "results",
        room_id: room.id,
      },
    }),
    supabase.from("profiles")
      .select("full_name")
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase.from("referral_profiles")
      .select("referral_code")
      .eq("user_id", user.id)
      .maybeSingle(),
  ]);

  if (!active) return;

  if (resultsResponse.error) {
    setResultStatsError(resultsResponse.error.message);
    if (isHost) setHostAnalyticsError(resultsResponse.error.message);
    setResultStatsLoading(false);
    toast({
      title: "Could not load your quiz details",
      description: resultsResponse.error.message,
      variant: "destructive",
    });
    return;
  }

  if (resultsResponse.data?.is_host && !resultsResponse.data?.is_participant) {
    setHostOnlyResults(true);
    const report = parseLiveQuizHostAnalytics(resultsResponse.data.host_analytics);
    if (report) {
      setHostAnalytics(report);
    } else {
      setHostAnalyticsError("The host performance report is unavailable. Please refresh to try again.");
    }
    loadedResultsRoom.current = room.id;
    setResultStatsLoading(false);
    return;
  }

  if (resultsResponse.data?.is_host) {
    const report = parseLiveQuizHostAnalytics(resultsResponse.data.host_analytics);
    if (report) {
      setHostAnalytics(report);
    } else {
      setHostAnalyticsError("The host performance report is unavailable. Please refresh to try again.");
    }
  }

  const answers = resultsResponse.data?.answers ?? [];
  const topicStats = buildLiveQuizStudentTopicStats(
    room.questions.map((question) => question.topic),
    answers,
  );
  const weakest = topicStats.find((topic) => topic.accuracy < 60) || null;
  const answerElapsed = answers.reduce(
    (latest, answer) => Math.max(latest, answer.time_taken),
    0,
  );

  setQuizResultStats({
    correct: answers.filter((answer) => answer.is_correct).length,
    total: room.questions.length,
    secondsUsed: Number.isInteger(resultsResponse.data?.seconds_used) &&
      resultsResponse.data.seconds_used >= 0
      ? resultsResponse.data.seconds_used
      : answerElapsed,
    weakestTopic: weakest,
    topics: topicStats,
  });

  if (profileResult.error) {
    toast({
      title: "Could not load your profile name",
      description: profileResult.error.message,
      variant: "destructive",
    });
  }

  if (referralResult.error) {
    toast({
      title: "Could not load your referral code",
      description: referralResult.error.message,
      variant: "destructive",
    });
  }

  setResultProfileName(profileResult.data?.full_name || "");
  setResultReferralCode(referralResult.data?.referral_code || "");
  loadedResultsRoom.current = room.id;
  setResultStatsLoading(false);
};

    loadResultDetails().catch((error: unknown) => {
      if (active) {
        const message = errorMessage(error, "Please refresh and try again.");
        setResultStatsError(message);
        if (isHost) setHostAnalyticsError(message);
        setResultStatsLoading(false);
        toast({
          title: "Could not load your quiz details",
          description: message,
          variant: "destructive",
        });
      }
    });

    return () => {
      active = false;
    };
  }, [quizEnded, room, user, toast, isHost]);

  // One shared countdown for the entire quiz, independent of whether a
  // participant has answered the current question.
  useEffect(() => {
    if (room?.status !== "live" || quizEnded || !room.started_at) return;
    const updateRemaining = () => {
      const startedAt = new Date(room.started_at as string).getTime();
      const remaining = Math.max(0, Math.ceil(
        (room.duration_seconds - (Date.now() - startedAt) / 1000)
      ));
      setTimeLeft(remaining);

      if (remaining === 0 && isHost && expiryHandledRoom.current !== room.id) {
        expiryHandledRoom.current = room.id;
        void (async () => {
          const { data, error } = await supabase.functions.invoke("live-quiz", {
            body: { action: "end", room_id: room.id },
          });
          if (error || data?.error) {
            expiryHandledRoom.current = null;
            toast({
              title: "Quiz time has ended",
              description: data?.error || error?.message || "Unable to close the room automatically.",
              variant: "destructive",
            });
          } else {
            await refreshRoom();
          }
        })();
      }
    };

    updateRemaining();
    const interval = setInterval(updateRemaining, 1000);
    return () => clearInterval(interval);
  }, [room?.id, room?.status, room?.started_at, room?.duration_seconds, quizEnded, isHost, refreshRoom, toast]);

  // Give every player visible in-app warnings before the shared quiz deadline.
  // sessionStorage prevents duplicate alerts when the room rerenders or refreshes.
  useEffect(() => {
    if (room?.status !== "live" || quizEnded || !room.started_at || timeLeft <= 0) {
      if (quizEnded || room?.status === "ended") setTimerWarning(null);
      return;
    }

    const thresholds = [
      { seconds: 60, key: "one-minute", title: "1 minute remaining", description: "You have one minute left. Review your answers and get ready to finish." },
      { seconds: 30, key: "thirty-seconds", title: "30 seconds remaining", description: "Time is almost up. Submit or finish your current answer now." },
      { seconds: 10, key: "ten-seconds", title: "Final 10 seconds", description: "Hurry! The quiz will close automatically when the countdown reaches zero." },
    ] as const;

    const warning = thresholds.find((item) => timeLeft <= item.seconds &&
      (item.seconds === 60 ? timeLeft > 30 : item.seconds === 30 ? timeLeft > 10 : true));
    if (!warning) return;

    const storageKey = `rockcbt:live-quiz-warning:${room.id}:${warning.key}`;
    let alreadyShown = timerWarningsShown.current.has(storageKey);
    try {
      alreadyShown = alreadyShown || sessionStorage.getItem(storageKey) === "shown";
    } catch {
      // In-app warning still works when browser storage is unavailable.
    }
    if (alreadyShown) return;

    timerWarningsShown.current.add(storageKey);
    try {
      sessionStorage.setItem(storageKey, "shown");
    } catch {
      // Keep the in-memory guard if storage is unavailable.
    }
    setTimerWarning(warning.key);
    toast({
      title: warning.title,
      description: warning.description,
      variant: warning.key === "ten-seconds" ? "destructive" : "default",
    });
  }, [room?.id, room?.status, room?.started_at, quizEnded, timeLeft, toast]);

  // Anti-cheating: tab switch detection
  useEffect(() => {
    if (room?.status !== "live") return;
    const handleVisibility = () => {
      if (document.hidden) {
        setTabWarning(true);
        toast({ title: "⚠️ Warning", description: "Do not leave the quiz screen!", variant: "destructive" });
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, [room?.status, toast]);

  const questions: QuizQuestion[] = room?.questions || [];
  const currentQuestionBase = questions[currentQ];
  const currentQuestion = currentQuestionBase ? {
    ...currentQuestionBase,
    correct_answer: privateAnswer?.correct_answer,
    exam_hint: privateAnswer?.exam_hint,
    explanation: privateAnswer?.explanation,
  } : undefined;

  const submitAnswer = async (option: string | null) => {
    if (!user || !room || !isParticipant || hasSubmitted || room.status !== "live") return;
    const questionIndex = currentQ;
    const roomId = room.id;
    const nextPending = { ...readPendingQuizAnswers(roomId, user.id), [questionIndex]: option };
    writePendingQuizAnswers(roomId, user.id, nextPending);
    pendingAnswerSyncRef.current = true;
    answerSaveInFlightRef.current.add(questionIndex);
    setAnswerSyncState("saving");
    setSelectedOption(option);
    setAnswered(option !== null);
    setShowResult(false);
    setAnswersByQuestion((current) => ({ ...current, [questionIndex]: option }));
    try {
      const { data, error } = await supabase.functions.invoke("live-quiz", {
        body: { action: "submit", room_id: roomId, question_index: questionIndex, selected_option: option },
      });
      if (error) throw new Error(await getFunctionErrorMessage(error, "Your answer is safely stored on this device and will sync when the connection returns."));
      if (data?.error) throw new Error(data.error);
      if (data?.result?.quiz_expired) {
        await refreshRoom();
        throw new Error("The quiz time has ended. Your answer is retained on this device.");
      }
      const remaining = removeSyncedQuizAnswer(readPendingQuizAnswers(roomId, user.id), questionIndex, option);
      writePendingQuizAnswers(roomId, user.id, remaining);
      pendingAnswerSyncRef.current = Object.keys(remaining).length > 0;
      setAnswerSyncState(pendingAnswerSyncRef.current ? "pending" : "synced");
    } catch (err: unknown) {
      const message = errorMessage(err, "Please try again.");

      if (message.toLowerCase().includes("4 free live quiz plays as a participant")) {
        const remaining = removeSyncedQuizAnswer(
          readPendingQuizAnswers(roomId, user.id),
          questionIndex,
          option,
        );
        writePendingQuizAnswers(roomId, user.id, remaining);
        pendingAnswerSyncRef.current = Object.keys(remaining).length > 0;
        setAnswerSyncState(pendingAnswerSyncRef.current ? "pending" : "synced");

        setAnswersByQuestion((current) => {
          const next = { ...current };
          delete next[questionIndex];
          return next;
        });
        setSelectedOption(null);
        setAnswered(false);
        setShowParticipantPaywall(true);
        return;
      }

      pendingAnswerSyncRef.current = true;
      setAnswerSyncState("pending");
      toast({
        title: "Answer saved on this device",
        description: "The server has not confirmed it yet. Keep this page open; ROCKCBT will retry automatically when your connection returns.",
      });
      console.warn("[Live Quiz] Answer sync pending:", message);
    } finally {
      answerSaveInFlightRef.current.delete(questionIndex);
    }
  };

  const handleAnswer = async (option: string) => {
    await submitAnswer(option);
  };

  const syncPendingQuizAnswers = useCallback(async () => {
    if (!user || !room || !isParticipant || hasSubmitted || room.status !== "live" || !navigator.onLine || syncingPendingAnswersRef.current) return;
    const pending = readPendingQuizAnswers(room.id, user.id);
    const entries = Object.entries(pending).sort(([a], [b]) => Number(a) - Number(b));
    if (!entries.length) {
      pendingAnswerSyncRef.current = false;
      setAnswerSyncState("synced");
      return;
    }
    setAnswerSyncState("saving");
    syncingPendingAnswersRef.current = true;
    try {
    for (const [indexText, option] of entries) {
      const questionIndex = Number(indexText);
      if (answerSaveInFlightRef.current.has(questionIndex)) continue;
      try {
        const { data, error } = await supabase.functions.invoke("live-quiz", {
          body: { action: "submit", room_id: room.id, question_index: questionIndex, selected_option: option },
        });
        if (error || data?.error || data?.result?.quiz_expired) throw error || new Error(data?.error || "Quiz expired");
        const latest = removeSyncedQuizAnswer(readPendingQuizAnswers(room.id, user.id), questionIndex, option);
        writePendingQuizAnswers(room.id, user.id, latest);
      } catch (error) {
        pendingAnswerSyncRef.current = true;
        setAnswerSyncState("pending");
        console.warn("[Live Quiz] Automatic answer retry failed:", error);
        return;
      }
    }
    const remaining = readPendingQuizAnswers(room.id, user.id);
    pendingAnswerSyncRef.current = Object.keys(remaining).length > 0;
    setAnswerSyncState(pendingAnswerSyncRef.current ? "pending" : "synced");
    if (!pendingAnswerSyncRef.current) await refreshRoom();
    } finally {
      syncingPendingAnswersRef.current = false;
    }
  }, [user, room, isParticipant, hasSubmitted, refreshRoom]);

  useEffect(() => {
    if (!pendingAnswerSyncRef.current || !isParticipant) return;
    const retry = () => { void syncPendingQuizAnswers(); };
    window.addEventListener("online", retry);
    const interval = window.setInterval(retry, 12000);
    retry();
    return () => {
      window.removeEventListener("online", retry);
      window.clearInterval(interval);
    };
  }, [syncPendingQuizAnswers, isParticipant]);

  const advanceQuestion = () => {
    if (hasSubmitted || !room || currentQ >= room.questions.length - 1) return;
    setCurrentQ((index) => Math.min(room.questions.length - 1, index + 1));
  };

  const goToPreviousQuestion = () => {
    if (hasSubmitted || currentQ <= 0) return;
    setCurrentQ((index) => Math.max(0, index - 1));
  };

  const finalizeQuiz = async () => {
    if (!room || !user || !isParticipant || hasSubmitted || submittingQuiz) return;
    setSubmittingQuiz(true);
    try {
      await syncPendingQuizAnswers();
      const pendingAnswers = readPendingQuizAnswers(room.id, user.id);
      if (Object.keys(pendingAnswers).length > 0) {
        throw new Error("Some answers are still waiting to sync. Reconnect to the internet and wait until all answers show Saved to server before submitting.");
      }
      const { data, error } = await supabase.functions.invoke("live-quiz", {
        body: { action: "finalize", room_id: room.id },
      });
      if (error) throw new Error(await getFunctionErrorMessage(error, "Your quiz could not be submitted."));
      if (data?.error) throw new Error(data.error);
      setHasSubmitted(true);
      toast({
        title: "Quiz submitted!",
        description: `Your final score is ${data?.result?.score ?? 0} points. Waiting for the other players.`,
      });
      await refreshRoom();
    } catch (error: unknown) {
      toast({ title: "Submission failed", description: errorMessage(error, "Please try again."), variant: "destructive" });
    } finally {
      setSubmittingQuiz(false);
    }
  };

  const leaveQuiz = async () => {
    if (!room || !user || !isParticipant || isHost || hasLeft || leavingQuiz) return;
    setLeavingQuiz(true);
    try {
      if (!hasSubmitted) {
        await syncPendingQuizAnswers();
        if (Object.keys(readPendingQuizAnswers(room.id, user.id)).length > 0) {
          throw new Error("Your unsynced answers could not be saved. Reconnect and try leaving again.");
        }
      }
      const { data, error } = await supabase.functions.invoke("live-quiz", {
        body: { action: "leave", room_id: room.id },
      });
      if (error) throw new Error(await getFunctionErrorMessage(error, "You could not leave this quiz."));
      if (data?.error) throw new Error(data.error);
      setHasLeft(true);
      toast({
        title: "You left the quiz",
        description: hasSubmitted
          ? "Your submitted score and answers remain saved in the room results."
          : "Your saved answers remain in the room, and your participation is marked as left.",
      });
      navigate("/dashboard");
    } catch (error: unknown) {
      toast({
        title: "Could not leave quiz",
        description: errorMessage(error, "Please try again."),
        variant: "destructive",
      });
    } finally {
      setLeavingQuiz(false);
    }
  };

  const endRoom = async () => {
    if (!room || !isHost || room.status !== "live" || endingRoom) return;
    setEndingRoom(true);
    try {
      const { data, error } = await supabase.functions.invoke("live-quiz", {
        body: { action: "end_now", room_id: room.id },
      });
      if (error) throw new Error(await getFunctionErrorMessage(error, "The quiz could not be ended."));
      if (data?.error) throw new Error(data.error);
      setShowEndConfirm(false);
      await refreshRoom();
      toast({ title: "Quiz ended", description: "Final scores and reports are ready." });
    } catch (error: unknown) {
      toast({
        title: "Could not end quiz",
        description: errorMessage(error, "Please try again."),
        variant: "destructive",
      });
    } finally {
      setEndingRoom(false);
    }
  };

  const handleStart = async () => {
    if (!room || !isHost) return;
    const { data, error } = await supabase.functions.invoke("live-quiz", {
      body: { action: "start", room_id: room.id },
    });
    if (error || data?.error) {
      toast({ title: "Unable to start quiz", description: data?.error || error?.message || "Please try again.", variant: "destructive" });
      return;
    }
    await refreshRoom();
  };

  const [rematchLoading, setRematchLoading] = useState(false);

  const handleRematch = async () => {
    if (!room || !user || !isHost || rematchLoading) return;
    setRematchLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("live-quiz", {
        body: { action: "rematch", room_id: room.id },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      const nextCode = data?.room?.room_code;
      if (!nextCode) throw new Error("The rematch room could not be created.");
      const inviteUrl = `${window.location.origin}/q/${nextCode}`;
      toast({ title: "Rematch room created", description: "Share the new room code with everyone from the last game." });
      if (navigator.share) {
        try {
          await navigator.share({ title: "Rematch challenge!", text: `Join our rematch with code ${nextCode}`, url: inviteUrl });
        } catch (error) {
          if (!(error instanceof Error && error.name === "AbortError")) {
            toast({ title: "Could not share rematch", description: errorMessage(error, "Please share the room code manually."), variant: "destructive" });
          }
        }
      }
      navigate(`/quiz-room/${nextCode}`);
    } catch (error: unknown) {
      toast({ title: "Could not start rematch", description: errorMessage(error, "Please try again."), variant: "destructive" });
    } finally {
      setRematchLoading(false);
    }
  };

  const copyRoomCode = async () => {
    try {
      await navigator.clipboard.writeText(roomCode || "");
      setCopied(true);
      toast({ title: "Room code copied!" });
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast({ title: "Room code", description: roomCode });
    }
  };

  const shareLink = async () => {
    const url = `${window.location.origin}/q/${roomCode}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: "Join my quiz!", url });
      } catch (error) {
        if (!(error instanceof Error && error.name === "AbortError")) {
          toast({ title: "Could not share quiz", description: errorMessage(error, "Please copy the room link manually."), variant: "destructive" });
        }
      }
    } else {
      try {
        await navigator.clipboard.writeText(url);
        toast({ title: "Link copied!" });
      } catch {
        toast({ title: "Share link", description: url });
      }
    }
  };

  if (loading) {
    return <PageLoader />;
  }

  // ENDED
  if (quizEnded) {
    const sorted = [...participants].sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
    const winner = sorted[0];
    const myRank = sorted.findIndex((p) => p.is_self) + 1;
    const myScore = sorted.find((p) => p.is_self)?.score ?? 0;
    const isChampion = Boolean(winner?.is_self);
    const resultSubject = room.quiz_type === "examination" && room.examination
      ? `${room.examination}${room.exam_year ? ` ${room.exam_year}` : ""} · ${room.subject}`
      : `General quiz · ${room.subject}`;
    const reportMetadata = {
      title: resultSubject,
      subject: room.subject,
      roomCode: room.room_code,
      questionCount: questions.length,
      completedAt: room.ended_at,
    };
    return (
      <div className="quiz-results-page min-h-screen bg-[#f4f7fb] px-4 py-5 pb-[calc(2rem+env(safe-area-inset-bottom))] sm:px-6 sm:py-7">
        <div className="quiz-results-desktop">
        <main className="quiz-results-layout mx-auto max-w-6xl">
          <section className={cn("quiz-results-hero", isChampion && "quiz-results-hero-champion")}>
            <div className="quiz-results-glow quiz-results-glow-one" />
            <div className="quiz-results-glow quiz-results-glow-two" />
            <div className="quiz-results-hero-content">
              <div className="quiz-results-trophy" aria-hidden="true">
                {isChampion ? <Trophy className="h-9 w-9" /> : <CheckCircle2 className="h-8 w-8" />}
              </div>
              <p className="quiz-results-eyebrow">{isChampion ? "Victory secured" : "Battle finished"}</p>
              <h1>{isChampion ? "You’re the champion!" : "Quiz complete!"}</h1>
              <p className="quiz-results-subtitle">{isChampion ? "Excellent work — you came out on top." : "Great effort. Here’s how everyone performed."}</p>
              <p className="mt-2 text-sm font-semibold text-primary-foreground/90">{resultSubject}</p>
            </div>

            {winner && (
              <div className="quiz-results-champion-card">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="quiz-results-crown"><Crown className="h-5 w-5" /></div>
                  <div className="min-w-0 text-left">
                    <p className="text-xs font-bold uppercase tracking-[0.16em] text-primary">Quiz champion</p>
                    <p className="truncate text-lg font-extrabold">{winner.display_name}{isChampion ? " · You" : ""}</p>
                  </div>
                </div>
                <p className="shrink-0 text-xl font-extrabold text-primary">{winner.score ?? "—"}<span className="ml-1 text-xs font-semibold">pts</span></p>
              </div>
            )}

            <div className="quiz-results-stats">
              <div><span>{isParticipant ? "Your score" : "Players"}</span><strong>{isParticipant ? <>{myScore} <small>pts</small></> : participants.length}</strong></div>
              <div><span>{isParticipant ? "Your place" : "Topics"}</span><strong>{isParticipant ? <>{myRank > 0 ? `#${myRank}` : "—"} <small>{participants.length ? `/ ${participants.length}` : ""}</small></> : new Set(questions.map((question) => question.topic?.trim()).filter(Boolean)).size}</strong></div>
              <div><span>Questions</span><strong>{questions.length}</strong></div>
            </div>
          </section>

          <section className="quiz-results-leaderboard">
            <div className="quiz-results-section-heading">
              <div><p className="text-xs font-bold uppercase tracking-[0.16em] text-primary">Final standings</p><h2 className="text-lg font-extrabold">Leaderboard</h2></div>
              <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-bold text-primary">{participants.length} players</span>
            </div>
            <div className="mb-3 grid grid-cols-2 gap-2">
              <Card className="rounded-2xl border-border/60 shadow-none"><CardContent className="p-3"><p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Highest score</p><p className="mt-1 truncate text-sm font-extrabold">{sorted[0]?.display_name || "—"}</p><p className="text-xs font-semibold text-primary">{sorted[0]?.score ?? 0} pts</p></CardContent></Card>
              <Card className="rounded-2xl border-border/60 shadow-none"><CardContent className="p-3"><p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Lowest score</p><p className="mt-1 truncate text-sm font-extrabold">{sorted[sorted.length - 1]?.display_name || "—"}</p><p className="text-xs font-semibold text-muted-foreground">{sorted[sorted.length - 1]?.score ?? 0} pts</p></CardContent></Card>
            </div>
            <div className="quiz-results-player-list space-y-2">
              {sorted.map((p, i) => (
                <Card key={`${p.display_name}-${i}`} className={cn("quiz-results-player overflow-hidden rounded-2xl border-border/60 shadow-none", i === 0 && "quiz-results-player-winner", p.is_self && "quiz-results-player-self")}>
                  <CardContent className="flex min-w-0 items-center gap-3 p-3 sm:p-4">
                    <div className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-extrabold", i === 0 ? "bg-primary text-primary-foreground" : "bg-secondary text-foreground")}>
                      {i === 0 ? <Crown className="h-5 w-5" /> : i + 1}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold">{p.display_name} {p.is_self && "(You)"}</p>
                      {i === 0 && <span className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-primary"><Crown className="h-3 w-3" /> Champion</span>}
                      {p.is_self && <span className="mt-0.5 block text-[10px] font-semibold text-primary">Your result</span>}
                    </div>
                    <p className="shrink-0 text-sm font-extrabold tabular-nums text-primary">{p.score === null ? "—" : `${p.score} pts`}</p>
                  </CardContent>
                </Card>
              ))}
            </div>
          </section>

          <div className="quiz-results-actions">
            {isHost && <Button className="quiz-results-rematch h-12 w-full rounded-xl text-base font-bold shadow-md" onClick={handleRematch} disabled={rematchLoading || participants.length === 0}>
              {rematchLoading ? "Preparing rematch..." : "Rematch with same players"}
            </Button>}
            <Button variant="outline" className="h-12 w-full rounded-xl text-base font-bold" onClick={() => navigate("/live-quiz")}>Create another quiz</Button>
            <Button variant="outline" className="h-12 w-full rounded-xl text-base font-bold" onClick={() => navigate("/dashboard")}>Back to Dashboard</Button>
          </div>
          <div className="quiz-results-insights">
            {!hostOnlyResults && quizResultStats && (
              <LiveQuizTopicReport subject={room.subject} topics={quizResultStats.topics} />
            )}
            {!hostOnlyResults && resultStatsLoading && !quizResultStats && (
              <p className="mx-auto mt-4 max-w-5xl rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600" role="status">
                Preparing your personal topic report…
              </p>
            )}
            {!hostOnlyResults && resultStatsError && (
              <div className="mx-auto mt-4 flex max-w-5xl flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/20 bg-destructive/5 p-4 text-sm text-destructive" role="alert">
                <p>Your personal topic report could not be loaded: {resultStatsError}</p>
                <Button variant="outline" onClick={() => window.location.reload()}>Reload report</Button>
              </div>
            )}
            {isHost && resultStatsLoading && !hostAnalytics && !hostAnalyticsError && (
              <p className="mx-auto mt-4 max-w-5xl rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600" role="status">
                Preparing the private participant and topic report…
              </p>
            )}
            {isHost && hostAnalytics && <LiveQuizHostAnalytics analytics={hostAnalytics} report={reportMetadata} />}
            {isHost && hostAnalyticsError && (
              <div className="mx-auto mt-4 flex max-w-5xl flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/20 bg-destructive/5 p-4 text-sm text-destructive" role="alert">
                <p>{hostAnalyticsError}</p>
                <Button variant="outline" onClick={() => window.location.reload()}>Reload report</Button>
              </div>
            )}
          </div>
        </main>
        </div>
        <div className="quiz-results-mobile">
          {hostOnlyResults && (
            <section className="mx-auto w-full max-w-xl space-y-4">
              <Card className="rounded-3xl border-border/60 shadow-sm">
                <CardContent className="space-y-2 p-5 text-center">
                  <p className="text-xs font-bold uppercase tracking-[0.16em] text-primary">Host results</p>
                  <h2 className="text-2xl font-extrabold">Final standings</h2>
                  <p className="text-sm text-muted-foreground">{resultSubject} · {questions.length} questions · {participants.length} players</p>
                  {winner && <p className="pt-2 text-lg font-bold">{winner.display_name} won with {winner.score} points.</p>}
                </CardContent>
              </Card>
              <div className="space-y-2">
                {sorted.map((participant, index) => (
                  <Card key={`${participant.display_name}-${index}`} className="rounded-2xl border-border/60 shadow-none">
                    <CardContent className="flex items-center gap-3 p-4">
                      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 font-extrabold text-primary">{index + 1}</span>
                      <span className="min-w-0 flex-1 truncate font-semibold">{participant.display_name}</span>
                      <span className="font-extrabold tabular-nums text-primary">{participant.score === null ? "—" : `${participant.score} pts`}</span>
                    </CardContent>
                  </Card>
                ))}
              </div>
              {resultStatsLoading && !hostAnalytics && !hostAnalyticsError && <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600" role="status">Preparing the private participant and topic report…</p>}
              {hostAnalytics && <LiveQuizHostAnalytics analytics={hostAnalytics} report={reportMetadata} />}
              {hostAnalyticsError && <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/20 bg-destructive/5 p-4 text-sm text-destructive" role="alert"><p>{hostAnalyticsError}</p><Button variant="outline" onClick={() => window.location.reload()}>Reload report</Button></div>}
              <Button className="h-12 w-full rounded-xl font-bold" onClick={handleRematch} disabled={rematchLoading || participants.length === 0}>
                {rematchLoading ? "Preparing rematch..." : "Rematch with same players"}
              </Button>
              <Button variant="outline" className="h-12 w-full rounded-xl font-bold" onClick={() => navigate("/live-quiz")}>Create another quiz</Button>
              <Button variant="outline" className="h-12 w-full rounded-xl font-bold" onClick={() => navigate("/dashboard")}>Back to Dashboard</Button>
            </section>
          )}
          {!hostOnlyResults && quizResultStats && (
            <>
              <QuizResultMobileShare
                resultId={room.id}
                roomCode={room.room_code}
                isSolo={false}
                subject={resultSubject}
                userId={user?.id || ""}
                profileName={resultProfileName || participants.find((p) => p.is_self)?.display_name || ""}
                referralCode={resultReferralCode}
                correct={quizResultStats.correct}
                total={quizResultStats.total}
                rank={myRank || 1}
                participantCount={participants.length}
                bestScoreThisWeek={null}
                secondsUsed={quizResultStats.secondsUsed}
                weakestTopic={quizResultStats.weakestTopic}
                showWeakspot={false}
                rematchAvailable={isHost && participants.length > 0}
                rematchLoading={rematchLoading}
                onRematch={() => void handleRematch()}
                onCreateAnother={() => navigate("/live-quiz")}
                onDashboard={() => navigate("/dashboard")}
              />
              <LiveQuizTopicReport subject={room.subject} topics={quizResultStats.topics} />
              {isHost && hostAnalytics && <LiveQuizHostAnalytics analytics={hostAnalytics} report={reportMetadata} />}
              {isHost && resultStatsLoading && !hostAnalytics && !hostAnalyticsError && <p className="mx-auto mt-4 max-w-xl rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600" role="status">Preparing the private participant and topic report…</p>}
              {isHost && hostAnalyticsError && <div className="mx-auto mt-4 flex max-w-xl flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/20 bg-destructive/5 p-4 text-sm text-destructive" role="alert"><p>{hostAnalyticsError}</p><Button variant="outline" onClick={() => window.location.reload()}>Reload report</Button></div>}
              <section className="mx-auto mt-4 w-full max-w-xl space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <Card className="rounded-2xl border-border/60 shadow-none"><CardContent className="p-3"><p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Highest score</p><p className="mt-1 truncate text-sm font-extrabold">{sorted[0]?.display_name || "—"}</p><p className="text-xs font-semibold text-primary">{sorted[0]?.score ?? 0} pts</p></CardContent></Card>
                  <Card className="rounded-2xl border-border/60 shadow-none"><CardContent className="p-3"><p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Lowest score</p><p className="mt-1 truncate text-sm font-extrabold">{sorted[sorted.length - 1]?.display_name || "—"}</p><p className="text-xs font-semibold text-muted-foreground">{sorted[sorted.length - 1]?.score ?? 0} pts</p></CardContent></Card>
                </div>
                <h3 className="text-sm font-extrabold">Final leaderboard</h3>
                {sorted.map((participant, index) => (
                  <Card key={`${participant.display_name}-${index}`} className="rounded-2xl border-border/60 shadow-none">
                    <CardContent className="flex items-center gap-3 p-3">
                      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-xs font-extrabold text-primary">{index + 1}</span>
                      <span className="min-w-0 flex-1 truncate text-sm font-semibold">{participant.display_name}{participant.is_self ? " · You" : ""}</span>
                      <span className="text-sm font-extrabold tabular-nums text-primary">{participant.score === null ? "—" : `${participant.score} pts`}</span>
                    </CardContent>
                  </Card>
                ))}
              </section>
            </>
          )}
          {!hostOnlyResults && !quizResultStats && (
            <div className="quiz-results-mobile-load-state" role={resultStatsError ? "alert" : "status"}>
              <p>{resultStatsError ? "Your quiz results could not be loaded." : "Loading your quiz results…"}</p>
              {resultStatsError && <p className="quiz-results-mobile-load-error">{resultStatsError}</p>}
              {resultStatsLoading && <div className="animate-spin h-7 w-7 rounded-full border-4 border-primary border-t-transparent" aria-label="Loading" />}
              {resultStatsError && <Button variant="outline" onClick={() => window.location.reload()}>Try again</Button>}
            </div>
          )}
        </div>
      </div>
    );
  }

  // WAITING ROOM
  if (room.status === "waiting") {
    return (
      <div className="quiz-waiting-room min-h-screen bg-[#f4f7fb] px-4 py-5 pb-[calc(2rem+env(safe-area-inset-bottom))] sm:px-6 sm:py-7">
        <main className="quiz-waiting-layout mx-auto max-w-6xl">
          <header className="quiz-waiting-header">
            <Button variant="ghost" size="icon" aria-label="Back to live quiz" className="h-10 w-10 shrink-0 rounded-full bg-white shadow-sm" onClick={() => navigate("/live-quiz")}>
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <div className="min-w-0 flex-1">
              <div className="mb-1 inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/5 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-primary"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-primary" /> Room is open</div>
              <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Waiting Room</h1>
              <div className="quiz-waiting-meta mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <span>{room.subject}</span><span aria-hidden="true">·</span>
                <span>{room.room_code?.startsWith("D") ? "1-vs-1 Friend Battle" : "Group Quiz"}</span><span aria-hidden="true">·</span>
                <span>{questions.length} questions</span><span aria-hidden="true">·</span>
                <span>{Math.round(room.duration_seconds / 60)} minutes total</span>
              </div>
            </div>
          </header>

          <div className="quiz-waiting-grid">
            <Card className="quiz-waiting-code overflow-hidden rounded-3xl border-primary/20 bg-gradient-to-br from-primary/10 via-card to-card shadow-sm">
              <CardContent className="flex h-full flex-col items-center justify-center gap-4 p-5 text-center sm:p-8 lg:p-10">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10"><Users className="h-6 w-6 text-primary" /></div>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">Room code</p>
                  <p className="mt-2 break-all text-5xl font-black tracking-[0.22em] text-primary sm:text-6xl">{roomCode}</p>
                  <p className="mx-auto mt-3 max-w-lg text-sm leading-relaxed text-muted-foreground">Invite friends to join this room and compete in real time.</p>
                </div>
                <div className="flex flex-wrap justify-center gap-2">
                  <Button variant="outline" className="h-11 gap-2 rounded-xl px-5" onClick={copyRoomCode}>
                    <Copy className="h-4 w-4" /> {copied ? "Copied!" : "Copy Code"}
                  </Button>
                  <Button variant="outline" className="h-11 gap-2 rounded-xl px-5" onClick={shareLink}>
                    <Share2 className="h-4 w-4" /> Share Link
                  </Button>
                </div>
              </CardContent>
            </Card>

            <section className="quiz-waiting-players rounded-3xl border border-white bg-white p-4 shadow-[0_8px_24px_rgba(27,39,61,0.06)] sm:p-5">
              <div className="mb-4 flex items-center justify-between gap-3">
                <div><h2 className="text-base font-bold">Players in the room</h2><p className="mt-0.5 text-xs text-muted-foreground">Your competition is gathering</p></div>
                <span className="shrink-0 rounded-full bg-primary/10 px-3 py-1.5 text-xs font-bold text-primary">{participants.length} joined</span>
              </div>
              <div className="quiz-waiting-player-list space-y-2">
                {participants.map((p, index) => (
                  <Card key={`${p.display_name}-${index}`} className="rounded-2xl border-border/60 shadow-none">
                    <CardContent className="flex min-w-0 items-center gap-3 p-3">
                      <div className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-extrabold", p.is_host ? "bg-primary/10 text-primary" : "bg-secondary text-foreground")}>
                        {p.display_name[0]?.toUpperCase() || "?"}
                      </div>
                      <p className="min-w-0 flex-1 truncate text-sm font-semibold">{p.display_name}</p>
                      {p.is_host ? <span className="rounded-full bg-primary/10 px-2.5 py-1 text-[10px] font-bold text-primary">HOST</span> : <span className="text-xs text-muted-foreground">Player {index + 1}</span>}
                    </CardContent>
                  </Card>
                ))}
                {participants.length === 0 && <p className="rounded-xl bg-muted/40 px-4 py-6 text-center text-sm text-muted-foreground">Waiting for players to join…</p>}
              </div>
            </section>

            <section className="quiz-waiting-action space-y-3">
              {isHost ? (
                <Button className="h-14 w-full gap-2 rounded-2xl text-base font-bold shadow-md" onClick={handleStart} disabled={room.room_code?.startsWith("D") ? participants.length !== 2 : participants.length < 1}>
                  <Play className="h-5 w-5" /> {room.room_code?.startsWith("D") ? "Start Friend Battle" : "Start Quiz"}
                </Button>
              ) : <div className="rounded-2xl border bg-white px-4 py-4 text-center text-sm font-semibold text-muted-foreground">Waiting for host to start…</div>}
              {room.room_code?.startsWith("D") && participants.length < 2 && <p className="text-center text-xs text-muted-foreground">Share your challenge code. The battle starts when your friend joins.</p>}
              {isHost && !room.room_code?.startsWith("D") && <p className="text-center text-xs text-muted-foreground">You can start the quiz when you’re ready.</p>}
            </section>
          </div>
        </main>
      </div>
    );
  }

  // A host who did not opt into participation manages the room but never answers as a player.
  if (isHost && !isParticipant && room.status === "live") {
    const hostSorted = [...participants].sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
    const reportMetadata = {
      title: `${room.subject} live quiz`,
      subject: room.subject,
      roomCode: room.room_code,
      questionCount: questions.length,
      completedAt: room.ended_at,
    };
    return (
      <main className="min-h-screen bg-background px-4 py-8">
        <section className="mx-auto max-w-3xl space-y-5">
          <Card className="rounded-3xl border-primary/20 shadow-sm"><CardContent className="space-y-3 p-6">
            <p className="text-xs font-bold uppercase tracking-widest text-primary">Quiz host dashboard</p>
            <h1 className="text-2xl font-extrabold">Your quiz is live</h1>
            <p className="text-sm text-muted-foreground">{isParticipant ? "You have submitted your answers. Your host dashboard is ready while the remaining players finish." : "You created this quiz as host-only. Players answer on their own devices; your host account is not a player, so it cannot submit answers."}</p>
            <div className="rounded-2xl bg-muted p-4"><p className="text-xs text-muted-foreground">Room code</p><p className="text-3xl font-black tracking-widest">{room.room_code}</p><p className="mt-2 text-sm">Room timer · {Math.floor(timeLeft / 60)}:{String(timeLeft % 60).padStart(2, "0")} remaining</p></div>
            <div className="flex flex-wrap gap-2"><Button onClick={shareLink} className="flex-1"><Share2 className="mr-2 h-4 w-4"/>Share quiz link</Button><Button variant="outline" onClick={copyRoomCode}><Copy className="mr-2 h-4 w-4"/>Copy room code</Button><Button variant="outline" onClick={() => void refreshRoom()}>Refresh status</Button><Button variant="destructive" disabled={endingRoom} onClick={() => setShowEndConfirm(true)}>End quiz now</Button></div>
          </CardContent></Card>
          <Card className="rounded-3xl"><CardContent className="space-y-3 p-5"><h2 className="font-extrabold">Players and scores</h2>{hostSorted.length ? hostSorted.map((player, index) => <div key={`${player.display_name}-${index}`} className="flex items-center justify-between rounded-xl bg-muted/60 p-3"><span className="font-semibold">{index + 1}. {player.display_name}{player.has_left ? " · Left" : player.is_submitted ? " · Submitted" : " · Playing"}</span><span className="font-bold">{player.is_submitted ? `${player.score ?? 0} pts` : "Not submitted"}</span></div>) : <p className="text-sm text-muted-foreground">Waiting for players to join…</p>}</CardContent></Card>
          {isHost && hostAnalytics && <LiveQuizHostAnalytics analytics={hostAnalytics} report={reportMetadata} />}
          {isHost && resultStatsLoading && !hostAnalytics && !hostAnalyticsError && <p className="rounded-xl border bg-white p-4 text-sm text-slate-600" role="status">Preparing submitted participant reports…</p>}
          {isHost && hostAnalyticsError && <div className="rounded-xl border border-destructive/20 bg-destructive/5 p-4 text-sm text-destructive" role="alert">{hostAnalyticsError}</div>}
          <RoomEndConfirmation open={showEndConfirm} onOpenChange={setShowEndConfirm} onConfirm={() => void endRoom()} ending={endingRoom} />
        </section>
      </main>
    );
  }

  // A submitted participant waits here while the remaining players finish.
  if (isParticipant && hasSubmitted && !hasLeft && room.status === "live") {
    const waitingSorted = [...participants].sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
    const myParticipant = participants.find((player) => player.is_self);
    const reportMetadata = {
      title: `${room.subject} live quiz`,
      subject: room.subject,
      roomCode: room.room_code,
      questionCount: questions.length,
      completedAt: room.ended_at,
    };

    return (
      <main className="min-h-screen bg-background px-4 py-8">
        <section className="mx-auto max-w-2xl space-y-5">
          <Card className="rounded-3xl">
            <CardContent className="space-y-4 p-6">
              <div className="flex items-center gap-3">
                <CheckCircle2 className="h-8 w-8 text-green-600" />
                <div>
                  <p className="text-xs font-bold uppercase tracking-widest text-primary">Submission confirmed</p>
                  <h1 className="text-2xl font-extrabold">Your quiz is submitted</h1>
                </div>
              </div>
              <p className="text-sm text-muted-foreground">Your answers are saved and locked. You can follow the live standings while other players finish.</p>
              <div className="rounded-2xl bg-muted p-5">
                <p className="text-sm text-muted-foreground">Your current score</p>
                <p className="text-4xl font-black">{myParticipant?.score ?? 0} <span className="text-lg">pts</span></p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button className="flex-1" variant="outline" onClick={() => void refreshRoom()}>
                  <Trophy className="mr-2 h-4 w-4" /> Refresh leaderboard
                </Button>
                {isHost
                  ? <><Button className="flex-1" variant="outline" onClick={() => void refreshRoom()}>Refresh room</Button><Button className="flex-1" variant="destructive" disabled={endingRoom} onClick={() => setShowEndConfirm(true)}>End quiz now</Button></>
                  : <Button className="flex-1" variant="destructive" disabled={leavingQuiz} onClick={() => void leaveQuiz()}>{leavingQuiz ? "Leaving..." : "Leave Quiz"}</Button>}
              </div>
            </CardContent>
          </Card>
          {isHost && hostAnalytics && <LiveQuizHostAnalytics analytics={hostAnalytics} report={reportMetadata} />}
          {isHost && resultStatsLoading && !hostAnalytics && !hostAnalyticsError && <p className="rounded-xl border bg-white p-4 text-sm text-slate-600" role="status">Preparing submitted participant reports…</p>}
          {isHost && hostAnalyticsError && <div className="rounded-xl border border-destructive/20 bg-destructive/5 p-4 text-sm text-destructive" role="alert">{hostAnalyticsError}</div>}
          {isHost && <RoomEndConfirmation open={showEndConfirm} onOpenChange={setShowEndConfirm} onConfirm={() => void endRoom()} ending={endingRoom} />}
          <Card className="rounded-3xl">
            <CardContent className="space-y-3 p-5">
              <h2 className="font-extrabold">Live leaderboard</h2>
              {waitingSorted.length ? waitingSorted.map((player, index) => (
                <div key={`${player.display_name}-${index}`} className="flex items-center justify-between rounded-xl bg-muted/60 p-3">
                  <span className="font-semibold">{index + 1}. {player.display_name}{player.has_left ? " · Left" : player.is_submitted ? " · Submitted" : " · Still playing"}</span>
                  <span className="font-bold">{player.score === null ? "—" : `${player.score} pts`}</span>
                </div>
              )) : <p className="text-sm text-muted-foreground">Waiting for players…</p>}
            </CardContent>
          </Card>
        </section>
      </main>
    );
  }

  // A participant who has left cannot resume answering this room.
  if (isParticipant && !isHost && hasLeft && room.status !== "ended") {
    return (
      <main className="min-h-screen bg-background px-4 py-8">
        <section className="mx-auto max-w-lg">
          <Card className="rounded-3xl">
            <CardContent className="space-y-4 p-6">
              <h1 className="text-2xl font-extrabold">You left this quiz</h1>
              <p className="text-sm text-muted-foreground">Your submitted score and answers remain saved for the host's final results and analytics.</p>
              <Button className="w-full" onClick={() => navigate("/dashboard")}>Back to Dashboard</Button>
            </CardContent>
          </Card>
        </section>
      </main>
    );
  }
  // LIVE QUIZ
  if (!currentQuestion) return null;
  const progress = ((currentQ + 1) / questions.length) * 100;
  const timerPercent = room.duration_seconds > 0 ? (timeLeft / room.duration_seconds) * 100 : 0;
  const sorted = [...participants].sort((a, b) => (b.score ?? -1) - (a.score ?? -1));

  return (
    <>
    <div className={cn("quiz-live-shell min-h-screen bg-gradient-to-b from-background via-background to-primary/[0.045] flex flex-col pb-[env(safe-area-inset-bottom)]", showResult && "quiz-live-has-actions")}>
      {/* Shared countdown warning */}
      <AnimatePresence>
        {timerWarning && (
          <motion.div
            role="alert"
            aria-live="assertive"
            initial={{ y: -18, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -18, opacity: 0 }}
            className={cn(
              "quiz-live-timer-warning fixed left-3 right-3 top-3 z-[60] mx-auto flex max-w-xl items-center gap-3 rounded-2xl border px-4 py-3 shadow-xl sm:left-1/2 sm:right-auto sm:w-[min(92vw,34rem)] sm:-translate-x-1/2",
              timerWarning === "ten-seconds"
                ? "border-destructive/40 bg-destructive text-destructive-foreground"
                : "border-amber-500/30 bg-amber-50 text-amber-950 dark:bg-amber-950 dark:text-amber-50"
            )}
          >
            <AlertTriangle className="h-5 w-5 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-extrabold">
                {timerWarning === "one-minute" ? "1 minute remaining" : timerWarning === "thirty-seconds" ? "30 seconds remaining" : "Final 10 seconds"}
              </p>
              <p className="text-xs opacity-90">
                {timerWarning === "one-minute" ? "Review your answers. The quiz will close automatically at zero." : timerWarning === "thirty-seconds" ? "Time is almost up. Finish your current answer." : "Hurry! The quiz is about to close."}
              </p>
            </div>
            <button type="button" aria-label="Dismiss timer warning" onClick={() => setTimerWarning(null)} className="shrink-0 rounded-lg px-2 py-1 text-xs font-bold opacity-80 hover:opacity-100">Dismiss</button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Tab warning */}
      <AnimatePresence>
        {tabWarning && (
          <motion.div initial={{ y: -50 }} animate={{ y: 0 }} exit={{ y: -50 }} className="fixed top-0 left-0 right-0 z-50 bg-destructive text-destructive-foreground p-2 text-center text-xs font-semibold flex items-center justify-center gap-2">
            <AlertTriangle className="h-3.5 w-3.5" /> Do not leave the quiz screen!
            <Button variant="ghost" size="sm" className="h-6 text-[10px] text-destructive-foreground" onClick={() => setTabWarning(false)}>Dismiss</Button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Header */}
      <div className="quiz-live-header sticky top-0 z-30 border-b border-border/70 bg-card/95 px-4 py-3 shadow-sm backdrop-blur-xl">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1">
            <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-primary">{room.subject} · Live battle</span>
            <div className="flex items-center gap-2">
            <span className="text-xs font-extrabold tracking-wide text-foreground">QUESTION {currentQ + 1}<span className="font-medium text-muted-foreground"> / {questions.length}</span></span>
            <div className="h-2 w-24 overflow-hidden rounded-full bg-secondary sm:w-32">
              <div className="h-full bg-primary rounded-full transition-all" style={{ width: `${progress}%` }} />
            </div>
          </div>
          </div>
          <div className="flex items-center gap-2">
            <ScientificCalculator />
            <span className="hidden rounded-full bg-secondary px-2.5 py-1 text-[10px] font-semibold text-muted-foreground sm:inline-flex"><Users className="mr-1 h-3 w-3" />{participants.length} players</span>
            <div className="flex items-center gap-1.5 rounded-full border border-border/60 bg-background px-3 py-1.5">
            <Clock className={cn("h-3.5 w-3.5", timeLeft <= 10 ? "text-destructive" : timeLeft <= 60 ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground")} />
            <span className={cn("text-sm font-extrabold tabular-nums", timeLeft <= 10 && "text-destructive", timeLeft > 10 && timeLeft <= 60 && "text-amber-600 dark:text-amber-400")}>{`${Math.floor(timeLeft / 60)}:${String(timeLeft % 60).padStart(2, "0")}`}</span>
            </div>
          </div>
        </div>
        {/* Timer bar */}
        <div className="mx-auto mt-2 max-w-2xl">
          <div className="h-1 w-full bg-secondary rounded-full overflow-hidden">
            <motion.div className={cn("h-full rounded-full", timeLeft <= 10 ? "bg-destructive" : timeLeft <= 60 ? "bg-amber-500" : "bg-primary")} animate={{ width: `${timerPercent}%` }} transition={{ duration: 0.5 }} />
          </div>
        </div>
      </div>

      {/* Compact live participant strip */}
      <div className="mx-auto flex w-full max-w-5xl items-center gap-2 overflow-x-auto px-4 pt-3" aria-label="Quiz participants">
        {participants.map((participant, index) => (
          <div key={`${participant.display_name}-${index}`} className="flex shrink-0 items-center gap-1.5 rounded-full border bg-card px-2 py-1">
            <span className={cn("flex h-7 w-7 items-center justify-center rounded-full text-[10px] font-extrabold", participant.is_submitted ? "bg-[hsl(var(--success))]/15 text-[hsl(var(--success))]" : "bg-primary/10 text-primary")}>
              {participant.display_name.trim().split(/\\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase()}
            </span>
            <span className="max-w-[92px] truncate text-[11px] font-semibold">{participant.display_name}{participant.is_self ? " · You" : ""}</span>
            {participant.is_submitted && <CheckCircle2 className="h-3 w-3 text-[hsl(var(--success))]" aria-label="Submitted" />}
          </div>
        ))}
      </div>

      {/* Question */}
      <main className="quiz-live-main mx-auto grid w-full max-w-5xl flex-1 grid-cols-1 gap-5 px-4 py-6 sm:py-8 lg:grid-cols-[minmax(0,1fr)_280px]"><section className="quiz-live-question-column min-w-0 space-y-5">
        {hasSubmitted && <div className="rounded-2xl border border-[hsl(var(--success))]/25 bg-[hsl(var(--success))]/10 p-4"><p className="text-sm font-bold text-[hsl(var(--success))]">Your quiz has been submitted.</p><p className="mt-1 text-xs text-muted-foreground">Your answers are locked. You can follow the live leaderboard while other players finish.</p></div>}
        <motion.div className="quiz-live-question-motion" key={currentQ} initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }}>
          <div className="quiz-live-question-card relative overflow-hidden rounded-[28px] border border-primary/15 bg-gradient-to-br from-card via-card to-primary/[0.07] p-6 shadow-lg shadow-primary/5 sm:p-9"><div className="absolute -right-10 -top-10 h-36 w-36 rounded-full bg-primary/[0.07] blur-2xl" /><div className="relative"><div className="quiz-live-question-meta mb-4 flex items-center justify-between gap-3"><p className="text-xs font-extrabold uppercase tracking-[0.2em] text-primary">Your question</p><span className="rounded-full border border-border/60 bg-background/70 px-3 py-1 text-[10px] font-bold text-muted-foreground">Question {currentQ + 1} of {questions.length}</span></div>{currentQuestion.passage?.trim() && <section aria-label="English comprehension passage" className="mb-5 max-h-[55vh] overflow-y-auto overscroll-contain rounded-2xl border border-primary/15 bg-background/80 p-4 leading-7 sm:max-h-[60vh] sm:p-5 lg:max-h-[calc(100dvh-17rem)]"><div className="mb-2 flex items-center justify-between gap-3"><p className="text-xs font-bold uppercase tracking-wider text-primary">English Comprehension Passage</p><div className="flex shrink-0 items-center gap-1" aria-label="Passage text size controls"><button type="button" onClick={() => setPassageFontSize((size) => Math.max(14, size - 1))} disabled={passageFontSize <= 14} aria-label="Decrease passage text size" className="h-8 min-w-8 rounded-lg border border-border px-2 text-xs font-semibold disabled:opacity-40">A−</button><button type="button" onClick={() => setPassageFontSize((size) => Math.min(22, size + 1))} disabled={passageFontSize >= 22} aria-label="Increase passage text size" className="h-8 min-w-8 rounded-lg border border-border px-2 text-xs font-semibold disabled:opacity-40">A+</button></div></div><p className="whitespace-pre-wrap" style={{ fontSize: `${passageFontSize}px` }}>{currentQuestion.passage}</p></section>}<p className="quiz-live-question-text text-lg font-semibold leading-relaxed sm:text-xl">{currentQuestion.question_text}</p>{currentQuestion.diagram_url && <img src={currentQuestion.diagram_url} alt="Question diagram" className="mt-4 max-h-80 w-full rounded-xl object-contain" loading="lazy" decoding="async" />}</div></div>
        </motion.div>

        <div className="quiz-live-answer-section space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1"><p className="quiz-live-answer-label text-xs font-bold uppercase tracking-[0.14em] text-muted-foreground">Choose your answer</p><span role="status" aria-live="polite" className="text-[11px] font-semibold text-muted-foreground">{answerSyncState === "synced" ? "✓ Saved to server" : answerSyncState === "saving" ? "Saving answer…" : "Saved on this device · waiting to sync"}</span></div>
          <div className="quiz-live-answer-grid">
          {["A", "B", "C", "D", ...(currentQuestion.option_e?.trim() ? ["E"] : [])].map(opt => {
            const optKey = `option_${opt.toLowerCase()}` as keyof QuizQuestion;
            const text = currentQuestion[optKey] as string;
            const isSelected = selectedOption === opt;
            const isCorrect = opt === currentQuestion.correct_answer;
            let optionClass = "border-border/50 hover:border-primary/30";
            if (showResult) {
              if (isCorrect) optionClass = "border-[hsl(var(--success))] bg-[hsl(var(--success))]/10";
              else if (isSelected && !isCorrect) optionClass = "border-destructive bg-destructive/10";
            } else if (isSelected) {
              optionClass = "border-primary bg-primary/5";
            }

            return (
              <Card key={opt} role="button" tabIndex={hasSubmitted ? -1 : 0} aria-disabled={hasSubmitted} className={cn("quiz-live-answer cursor-pointer rounded-2xl border-2 transition-all duration-200 active:scale-[0.99] sm:rounded-2xl", optionClass, isSelected && "ring-2 ring-primary/25 shadow-md shadow-primary/10", hasSubmitted && "pointer-events-none", !hasSubmitted && "hover:-translate-y-0.5 hover:shadow-lg hover:shadow-primary/5")} onClick={() => handleAnswer(opt)}>
                <CardContent className="quiz-live-answer-content flex min-h-[64px] items-center gap-4 p-4 sm:p-5">
                  <div className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-sm font-extrabold", showResult && isCorrect ? "bg-[hsl(var(--success))] text-white" : showResult && isSelected ? "bg-destructive text-white" : "bg-secondary")}>
                    {showResult && isCorrect ? <CheckCircle2 className="h-4 w-4" /> : showResult && isSelected ? <XCircle className="h-4 w-4" /> : opt}
                  </div>
                  <p className="text-base font-medium leading-relaxed">{text}</p>
                </CardContent>
              </Card>
            );
          })}
          </div>
        </div>

        {/* Result feedback */}
        <AnimatePresence>
          {showResult && (
            <motion.div className="quiz-live-result space-y-2" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
              {selectedOption === currentQuestion.correct_answer ? (
                <div className="rounded-2xl border border-[hsl(var(--success))]/20 bg-[hsl(var(--success))]/10 p-4">
                  <p className="text-sm font-semibold text-[hsl(var(--success))]">✅ Correct! {currentQuestion.exam_hint || MOTIVATIONAL[Math.floor(Math.random() * MOTIVATIONAL.length)]}</p>
                </div>
              ) : (
                <div className="rounded-2xl border border-destructive/20 bg-destructive/10 p-4">
                  <p className="text-sm font-semibold text-destructive">❌ Not quite. {currentQuestion.exam_hint || `The correct answer is ${currentQuestion.correct_answer}.`}</p>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </section>

      <aside className="quiz-live-sidebar space-y-3 lg:sticky lg:top-28 lg:self-start">
        <Card className="overflow-hidden rounded-3xl border-border/60 bg-card/90 shadow-sm backdrop-blur">
          <CardContent className="space-y-4 p-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-sm font-extrabold">Live leaderboard</p>
                <p className="text-[11px] text-muted-foreground">Scores update when players submit</p>
              </div>
              <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-bold text-primary">{participants.length}</span>
            </div>
            <div className="quiz-live-leaderboard-list space-y-2">
              {sorted.map((participant, index) => (
                <div key={`${participant.display_name}-${index}`} className={cn("flex items-center gap-2 rounded-xl px-2.5 py-2", participant.is_self ? "bg-primary/10 ring-1 ring-primary/20" : "bg-secondary/50")}>
                  <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-extrabold", index === 0 ? "bg-primary text-primary-foreground" : "bg-background text-muted-foreground")}>{index + 1}</span>
                  <span className="min-w-0 flex-1 truncate text-xs font-semibold">{participant.display_name}{participant.is_self ? " · You" : ""}</span>
                  <span className="shrink-0 text-xs font-extrabold tabular-nums text-primary">{participant.score === null ? "—" : `${participant.score} pts`}</span>
                </div>
              ))}
              {participants.length === 0 && <p className="text-xs text-muted-foreground">Waiting for players…</p>}
            </div>
          </CardContent>
        </Card>

        <Card className="rounded-3xl border-border/60 bg-card/90 shadow-sm">
          <CardContent className="space-y-3 p-4">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">Room code</p>
              <p className="mt-1 text-2xl font-black tracking-[0.22em] text-primary">{roomCode}</p>
            </div>
            <Button variant="outline" className="w-full gap-2 rounded-xl" onClick={copyRoomCode}>
              <Copy className="h-4 w-4" /> {copied ? "Copied!" : "Copy room code"}
            </Button>
            {!isHost && !hasSubmitted && (
              <Button variant="destructive" className="w-full rounded-xl" disabled={leavingQuiz} onClick={() => setShowLeaveConfirm(true)}>
                Leave Quiz
              </Button>
            )}
            {isHost && (
              <Button variant="destructive" className="w-full rounded-xl" disabled={endingRoom} onClick={() => setShowEndConfirm(true)}>
                End quiz now
              </Button>
            )}
          </CardContent>
        </Card>
      </aside>
    </main>
    {isHost && !hasSubmitted && hostAnalytics && (
      <div className="px-4 pb-8">
        <LiveQuizHostAnalytics
          analytics={hostAnalytics}
          report={{
            title: `${room.subject} live quiz`,
            subject: room.subject,
            roomCode: room.room_code,
            questionCount: questions.length,
            completedAt: room.ended_at,
          }}
        />
      </div>
    )}
    </div>
    {isHost && <RoomEndConfirmation open={showEndConfirm} onOpenChange={setShowEndConfirm} onConfirm={() => void endRoom()} ending={endingRoom} />}
    {typeof document !== "undefined" && createPortal(
      <div className="quiz-live-advance-bar">
        <div className="quiz-live-advance-inner">
          {hasSubmitted ? (
            <p className="quiz-live-advance-waiting">Submitted · Waiting for other players</p>
          ) : (
            <div className="flex w-full items-center justify-between gap-2">
              <Button variant="outline" className="rounded-xl" onClick={goToPreviousQuestion} disabled={currentQ === 0}>
                Previous
              </Button>
              <span className="text-xs font-semibold text-muted-foreground">{Object.values(answersByQuestion).filter((answer) => answer !== null).length}/{questions.length} answered</span>
              <Button className="rounded-xl" onClick={advanceQuestion} disabled={currentQ >= questions.length - 1}>
                Next
              </Button>
              <Button className="rounded-xl" onClick={() => setShowSubmitConfirm(true)} disabled={submittingQuiz}>
                {submittingQuiz ? "Submitting..." : "Submit"}
              </Button>
            </div>
          )}
        </div>
      </div>,
      document.body
    )}
    <AlertDialog open={showLeaveConfirm} onOpenChange={(open) => !leavingQuiz && setShowLeaveConfirm(open)}>
      <AlertDialogContent className="w-[calc(100%-2rem)] max-w-md rounded-2xl border-border/70 bg-card p-5 shadow-2xl sm:p-6">
        <AlertDialogHeader className="space-y-2 text-left">
          <AlertDialogTitle className="text-lg font-extrabold">Leave this quiz?</AlertDialogTitle>
          <AlertDialogDescription className="text-sm leading-relaxed">
            {hasSubmitted
              ? "Your submitted answers and score will remain saved for the room."
              : "Your saved answers will remain in the room, but you will not be able to rejoin and continue answering."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="mt-2 gap-2 sm:gap-2">
          <AlertDialogCancel disabled={leavingQuiz} className="mt-0 rounded-xl">Stay in quiz</AlertDialogCancel>
          <AlertDialogAction
            disabled={leavingQuiz}
            onClick={(event) => {
              event.preventDefault();
              void leaveQuiz();
            }}
            className="rounded-xl bg-destructive px-5 text-destructive-foreground hover:bg-destructive/90"
          >
            {leavingQuiz ? "Leaving..." : "Leave quiz"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    <AlertDialog open={showSubmitConfirm} onOpenChange={(open) => !submittingQuiz && setShowSubmitConfirm(open)}>
      <AlertDialogContent className="w-[calc(100%-2rem)] max-w-md rounded-2xl border-border/70 bg-card p-5 shadow-2xl sm:p-6">
        <AlertDialogHeader className="space-y-2 text-left">
          <div className="mb-1 flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Trophy className="h-5 w-5" />
          </div>
          <AlertDialogTitle className="text-lg font-extrabold">Submit your quiz?</AlertDialogTitle>
          <AlertDialogDescription className="text-sm leading-relaxed">
            You have answered <span className="font-bold text-foreground">{Object.values(answersByQuestion).filter((answer) => answer !== null).length} of {questions.length}</span> questions.
            Once submitted, you cannot change your answers. Your score will be added to the live leaderboard.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="mt-2 gap-2 sm:gap-2">
          <AlertDialogCancel disabled={submittingQuiz} className="mt-0 rounded-xl">Continue quiz</AlertDialogCancel>
          <AlertDialogAction disabled={submittingQuiz} onClick={() => { void finalizeQuiz(); }} className="rounded-xl bg-primary px-5 text-primary-foreground hover:bg-primary/90">
            Submit quiz
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    <AlertDialog open={showParticipantPaywall} onOpenChange={setShowParticipantPaywall}>
      <AlertDialogContent className="w-[calc(100%-2rem)] max-w-md rounded-2xl border-border/70 bg-card p-5 shadow-2xl sm:p-6">
        <AlertDialogHeader className="space-y-2 text-left">
          <div className="mb-1 flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Crown className="h-5 w-5" />
          </div>
          <AlertDialogTitle className="text-lg font-extrabold">You've used all 4 free quiz plays</AlertDialogTitle>
          <AlertDialogDescription className="text-sm leading-relaxed">
            Your free ROCKCBT account includes 4 lifetime Live Quiz plays as a participant in rooms hosted by other people. Hosting or participating in your own room does not use this allowance. You have used all 4, so your answer cannot be submitted and you cannot continue playing in other people's Live Quizzes. Upgrade to ROCKCBT PRO for a one-time payment of ₦2,500 to join unlimited quizzes. An administrator can also reset your allowance.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="mt-2 gap-2 sm:gap-2">
          <AlertDialogCancel className="mt-0 rounded-xl">Maybe Later</AlertDialogCancel>
          <AlertDialogAction onClick={() => navigate("/dashboard?payment=subscribe")} className="rounded-xl bg-primary px-5 text-primary-foreground hover:bg-primary/90">
            Upgrade to PRO — ₦2,500
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    </>
  );
};

export default QuizRoom;
