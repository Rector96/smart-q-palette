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
import QuizResultMobileShare from "@/components/QuizResultMobileShare";
import PageLoader from "@/components/PageLoader";
import "./QuizRoom.css";

interface Participant {
  id: string;
  user_id: string;
  display_name: string;
  score: number;
  is_connected: boolean;
  is_submitted?: boolean;
  submitted_at?: string | null;
}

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
  host_id: string;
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
  paused_duration_remaining_seconds: number | null;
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

const parseQuizRoom = (value: unknown): QuizRoomState | null => {
  if (!isRecord(value) || !Array.isArray(value.questions) || !value.questions.every(isQuizQuestion)) return null;
  if (
    typeof value.id !== "string" ||
    typeof value.host_id !== "string" ||
    typeof value.room_code !== "string" ||
    typeof value.subject !== "string" ||
    typeof value.status !== "string" ||
    typeof value.current_question_index !== "number" ||
    typeof value.time_per_question !== "number" ||
    typeof value.duration_seconds !== "number"
  ) return null;
  return {
    id: value.id,
    host_id: value.host_id,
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
    paused_duration_remaining_seconds: typeof value.paused_duration_remaining_seconds === "number" ? value.paused_duration_remaining_seconds : null,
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
  const [submittingQuiz, setSubmittingQuiz] = useState(false);
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false);
  const [showEndRoomConfirm, setShowEndRoomConfirm] = useState(false);
  const [endingRoom, setEndingRoom] = useState(false);
  const [timeLeft, setTimeLeft] = useState(0);
  const [timerWarning, setTimerWarning] = useState<"one-minute" | "thirty-seconds" | "ten-seconds" | null>(null);
  const [passageFontSize, setPassageFontSize] = useState(16);
  const [showResult, setShowResult] = useState(false);
  const [privateAnswer, setPrivateAnswer] = useState<PrivateAnswer | null>(null);
  const [scores, setScores] = useState<Record<string, number>>({});
  const [quizEnded, setQuizEnded] = useState(false);
  const [tabWarning, setTabWarning] = useState(false);
  const [quizResultStats, setQuizResultStats] = useState<QuizResultStats | null>(null);
  const [hostOnlyResults, setHostOnlyResults] = useState(false);
  const [resultStatsLoading, setResultStatsLoading] = useState(true);
  const [resultStatsError, setResultStatsError] = useState("");
  const [resultProfileName, setResultProfileName] = useState("");
  const [resultReferralCode, setResultReferralCode] = useState("");
  const [resultRetryCount, setResultRetryCount] = useState(0);
  const roomCodeRef = useRef(roomCode);
  roomCodeRef.current = roomCode;
  const activeRoomId = useRef<string | null>(null);
  const activeRoomCode = useRef<string | null>(null);
  const roomGeneration = useRef(0);
  const roomRequestId = useRef(0);
  const answersByQuestionRef = useRef<Record<number, string | null>>({});
  const loadedResultsRoom = useRef<string | null>(null);
  const resultRoomRef = useRef(room);
  const resultRequestsInFlight = useRef(new Set<string>());
  const queuedResultRequests = useRef(new Set<string>());
  const currentResultRequestKey = useRef<string | null>(null);
  const resultComponentMounted = useRef(false);
  const expiryHandledRoom = useRef<string | null>(null);
  const timerWarningsShown = useRef<Set<string>>(new Set());
  const answerSaveVersions = useRef(new Map<number, number>());
  const answerSavePromises = useRef(new Map<number, Promise<boolean>>());
  const answerSavePending = useRef(new Set<number>());
  const submissionInProgress = useRef(false);

  useEffect(() => {
    resultComponentMounted.current = true;
    return () => {
      resultComponentMounted.current = false;
      queuedResultRequests.current.clear();
      currentResultRequestKey.current = null;
    };
  }, []);

  useEffect(() => {
    resultRoomRef.current = room;
    currentResultRequestKey.current = quizEnded && room?.id && user?.id
      ? `${room.id}:${user.id}`
      : null;
  }, [room, user?.id, quizEnded]);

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
    if (!roomCode || !user || roomCode !== roomCodeRef.current) return;
    const requestId = ++roomRequestId.current;
    const requestRoomCode = roomCode;
    const answerVersionsAtRequest = new Map(answerSaveVersions.current);
    const pendingAnswersAtRequest = new Set(answerSavePending.current);
    const { data, error } = await supabase.functions.invoke("live-quiz", {
      body: { action: "get", room_code: requestRoomCode },
    });
    if (requestId !== roomRequestId.current || requestRoomCode !== roomCodeRef.current) return;
    if (error) throw error;
    if (data?.error) throw new Error(data.error);
    const nextRoom = parseQuizRoom(data?.room);
    if (!nextRoom) throw new Error("Quiz room not found.");

    const roomChanged = activeRoomId.current !== nextRoom.id;
    if (roomChanged) {
      activeRoomId.current = nextRoom.id;
      activeRoomCode.current = requestRoomCode;
      roomGeneration.current += 1;
      answerSaveVersions.current.clear();
      answerSavePromises.current.clear();
      answerSavePending.current.clear();
      submissionInProgress.current = false;
      answersByQuestionRef.current = {};
      setCurrentQ(0);
      setAnswersByQuestion({});
      setSelectedOption(null);
      setAnswered(false);
      setShowResult(false);
      setSubmittingQuiz(false);
    } else {
      activeRoomCode.current = requestRoomCode;
    }

    setRoom(nextRoom);
    setIsHost(nextRoom.host_id === user.id);
    setParticipants(data.participants || []);
    const savedAnswers = Array.isArray(data.my_answers)
      ? Object.fromEntries(data.my_answers.map((answer: { question_index: number; selected_option: string | null }) => [answer.question_index, answer.selected_option])) as Record<number, string | null>
      : {};
    const mergedAnswers = { ...savedAnswers };
    if (!roomChanged) {
      const preservedQuestions = new Set([
        ...pendingAnswersAtRequest,
        ...answerSavePending.current,
        ...Array.from(answerSaveVersions.current.entries())
          .filter(([questionIndex, version]) => version > (answerVersionsAtRequest.get(questionIndex) ?? 0))
          .map(([questionIndex]) => questionIndex),
      ]);
      for (const questionIndex of preservedQuestions) {
        if (Object.prototype.hasOwnProperty.call(answersByQuestionRef.current, questionIndex)) {
          mergedAnswers[questionIndex] = answersByQuestionRef.current[questionIndex];
        }
      }
    }
    answersByQuestionRef.current = mergedAnswers;
    setAnswersByQuestion(mergedAnswers);
    setHasSubmitted(Boolean(data.my_is_submitted));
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
  }, [roomCode, user, refreshRoom]);
  // Load participants
  useEffect(() => {
    if (!room) return;
   const loadParticipants = async () => {
  const { data, error } = await supabase
    .from("quiz_participants")
    .select("*")
    .eq("room_id", room.id);

  if (error) {
    console.error("[Live Quiz] Participant refresh failed:", error);
    return;
  }

  if (data) setParticipants(data);
};
    loadParticipants();

    // Real-time participants
    const channel = supabase.channel(`room-${room.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "quiz_participants", filter: `room_id=eq.${room.id}` }, (payload) => {
        console.info("[Live Quiz] Participant change received:", payload.eventType);
        if (payload.eventType === "UPDATE" && payload.new?.is_submitted === true && payload.old?.is_submitted !== true) {
          const name = typeof payload.new?.display_name === "string" ? payload.new.display_name : "A player";
          const score = typeof payload.new?.score === "number" ? payload.new.score : 0;
          toast({ title: `${name} submitted`, description: `Final score: ${score} points.` });
        }
        void loadParticipants();
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "quiz_rooms", filter: `id=eq.${room.id}` }, () => {
        refreshRoom().catch((error: unknown) => {
          console.error("Could not refresh live quiz room:", error);
        });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "quiz_answers", filter: `room_id=eq.${room.id}` }, () => {
        // Reload scores
        loadScores();
      })
      .subscribe((status, error) => {
        console.info("[Live Quiz] Realtime channel status:", status, error ?? null);
        if (status === "SUBSCRIBED") {
          void loadParticipants();
        }
      });

    return () => { supabase.removeChannel(channel); };
  }, [room?.id, refreshRoom]);

  const loadScores = async () => {
    if (!room) return;
    const { data } = await supabase.from("quiz_participants").select("user_id, score, display_name").eq("room_id", room.id);
    if (data) {
      const s: Record<string, number> = {};
      data.forEach(p => { s[p.user_id] = p.score; });
      setScores(s);
      setParticipants(prev => prev.map(p => ({ ...p, score: data.find(d => d.user_id === p.user_id)?.score || p.score })));
    }
  };

  useEffect(() => {
    const roomId = room?.id;
    const userId = user?.id;
    const resultRoom = resultRoomRef.current;
    if (!quizEnded || !roomId || !userId || !resultRoom || resultRoom.id !== roomId ||
        loadedResultsRoom.current === roomId) return;

    const requestKey = `${roomId}:${userId}`;
    if (resultRequestsInFlight.current.has(requestKey)) {
      queuedResultRequests.current.add(requestKey);
      return;
    }
    resultRequestsInFlight.current.add(requestKey);

    let active = true;
    setResultStatsLoading(true);
    setResultStatsError("");
    setQuizResultStats(null);
    setHostOnlyResults(false);
    setResultProfileName("");
    setResultReferralCode("");

    const loadResultDetails = async () => {
      try {
        const [resultsResponse, profileResult, referralResult] = await Promise.all([
          supabase.functions.invoke("live-quiz", {
            body: {
              action: "results",
              room_id: roomId,
            },
          }),
          supabase.from("profiles")
            .select("full_name")
            .eq("user_id", userId)
            .maybeSingle(),
          supabase.from("referral_profiles")
            .select("referral_code")
            .eq("user_id", userId)
            .maybeSingle(),
        ]);

        if (!active) return;

        if (resultsResponse.error) {
          throw new Error(await getFunctionErrorMessage(resultsResponse.error, "Could not load quiz results."));
        }
        if (resultsResponse.data?.error) {
          throw new Error(String(resultsResponse.data.error));
        }

        if (resultsResponse.data?.is_host && !resultsResponse.data?.is_participant) {
          setHostOnlyResults(true);
          loadedResultsRoom.current = roomId;
          return;
        }

        const answers = resultsResponse.data?.answers ?? [];
        const topicTotals = new Map<string, { correct: number; total: number }>();

        for (const answer of answers) {
          const topic = resultRoom.questions[answer.question_index]?.topic?.trim();
          if (!topic) continue;

          const current = topicTotals.get(topic) || { correct: 0, total: 0 };
          current.total += 1;
          if (answer.is_correct) current.correct += 1;
          topicTotals.set(topic, current);
        }

        const weakest = [...topicTotals.entries()]
          .map(([topic, result]) => ({
            topic,
            accuracy: result.total > 0
              ? Math.round((result.correct / result.total) * 100)
              : 0,
          }))
          .sort((a, b) => a.accuracy - b.accuracy)[0] || null;

        setQuizResultStats({
          correct: answers.filter((answer) => answer.is_correct).length,
          total: resultRoom.questions.length,
          secondsUsed: answers.reduce(
            (total, answer) => total + answer.time_taken,
            0,
          ),
          weakestTopic: weakest,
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
        loadedResultsRoom.current = roomId;
      } catch (error: unknown) {
        if (!active) return;
        const message = errorMessage(error, "Please refresh and try again.");
        setResultStatsError(message);
        toast({
          title: "Could not load your quiz details",
          description: message,
          variant: "destructive",
        });
      } finally {
        resultRequestsInFlight.current.delete(requestKey);
        if (active) setResultStatsLoading(false);
        if (
          queuedResultRequests.current.delete(requestKey) &&
          resultComponentMounted.current &&
          currentResultRequestKey.current === requestKey &&
          loadedResultsRoom.current !== roomId
        ) {
          setResultRetryCount((count) => count + 1);
        }
      }
    };

    void loadResultDetails();
    return () => {
      active = false;
    };
  }, [quizEnded, room?.id, user?.id, resultRetryCount, toast]);

  const retryResultDetails = () => {
    const roomId = room?.id;
    const userId = user?.id;
    const requestKey = roomId && userId ? `${roomId}:${userId}` : "";
    if (!requestKey || resultStatsLoading || resultRequestsInFlight.current.has(requestKey)) return;

    setResultStatsError("");
    setResultStatsLoading(true);
    setResultRetryCount((count) => count + 1);
  };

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
        toast({ title: "Warning", description: "Do not leave the quiz screen!", variant: "destructive" });
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, [room?.status]);

  const questions: QuizQuestion[] = room?.questions || [];
  const currentQuestionBase = questions[currentQ];
  const currentQuestion = currentQuestionBase ? {
    ...currentQuestionBase,
    correct_answer: privateAnswer?.correct_answer,
    exam_hint: privateAnswer?.exam_hint,
    explanation: privateAnswer?.explanation,
  } : undefined;

  const isCurrentUserParticipant = Boolean(
    user && participants.some((participant) => participant.user_id === user.id)
  );
  const isHostOnly = isHost && !isCurrentUserParticipant;

  const submitAnswer = async (option: string | null): Promise<boolean> => {
    if (
      !user ||
      !room ||
      !roomCode ||
      roomCodeRef.current !== roomCode ||
      activeRoomId.current !== room.id ||
      activeRoomCode.current !== roomCode ||
      submissionInProgress.current ||
      isHostOnly ||
      hasSubmitted ||
      room.status !== "live"
    ) {
      return false;
    }

    const questionIndex = currentQ;
    const requestRoomId = room.id;
    const requestRoomCode = roomCode;
    const requestRoomGeneration = roomGeneration.current;
    const isCurrentRoomRequest = () =>
      activeRoomId.current === requestRoomId &&
      activeRoomCode.current === requestRoomCode &&
      roomCodeRef.current === requestRoomCode &&
      roomGeneration.current === requestRoomGeneration;
    const requestVersion = (answerSaveVersions.current.get(questionIndex) ?? 0) + 1;
    answerSaveVersions.current.set(questionIndex, requestVersion);
    answerSavePending.current.add(questionIndex);
    setSelectedOption(option);
    setAnswered(option !== null);
    setShowResult(false);
    const nextAnswers = { ...answersByQuestionRef.current, [questionIndex]: option };
    answersByQuestionRef.current = nextAnswers;
    setAnswersByQuestion(nextAnswers);

    const previousSave = answerSavePromises.current.get(questionIndex);
    const savePromise = (async (): Promise<boolean> => {
      try {
        if (previousSave) await previousSave;
        if (!isCurrentRoomRequest()) return false;
        const { data, error } = await supabase.functions.invoke("live-quiz", {
          body: {
            action: "submit",
            room_id: requestRoomId,
            question_index: questionIndex,
            selected_option: option,
          },
        });
        if (error) throw new Error(await getFunctionErrorMessage(error, "Your answer could not be saved."));
        if (data?.error) throw new Error(data.error);
        if (data?.result?.quiz_expired) {
          if (isCurrentRoomRequest()) await refreshRoom();
          throw new Error("The quiz time has ended.");
        }
        return true;
      } catch (err: unknown) {
        if (
          isCurrentRoomRequest() &&
          answerSaveVersions.current.get(questionIndex) === requestVersion
        ) {
          toast({ title: "Answer not saved", description: errorMessage(err, "Please try again."), variant: "destructive" });
        }
        return false;
      } finally {
        if (
          isCurrentRoomRequest() &&
          answerSaveVersions.current.get(questionIndex) === requestVersion
        ) {
          answerSavePending.current.delete(questionIndex);
        }
      }
    })();

    answerSavePromises.current.set(questionIndex, savePromise);
    return savePromise;
  };

  const handleAnswer = async (option: string) => {
    await submitAnswer(option);
  };

  const advanceQuestion = () => {
    if (hasSubmitted || !room || currentQ >= room.questions.length - 1) return;
    setCurrentQ((index) => Math.min(room.questions.length - 1, index + 1));
  };

  const goToPreviousQuestion = () => {
    if (hasSubmitted || currentQ <= 0) return;
    setCurrentQ((index) => Math.max(0, index - 1));
  };

  const finalizeQuiz = async () => {
    if (
      !room ||
      !user ||
      !roomCode ||
      roomCodeRef.current !== roomCode ||
      activeRoomId.current !== room.id ||
      activeRoomCode.current !== roomCode ||
      submissionInProgress.current ||
      isHostOnly ||
      hasSubmitted ||
      submittingQuiz
    ) return;
    const requestRoomId = room.id;
    const requestRoomCode = roomCode;
    const requestRoomGeneration = roomGeneration.current;
    const isCurrentFinalization = () =>
      activeRoomId.current === requestRoomId &&
      activeRoomCode.current === requestRoomCode &&
      roomCodeRef.current === requestRoomCode &&
      roomGeneration.current === requestRoomGeneration;
    submissionInProgress.current = true;
    setSubmittingQuiz(true);
    try {
      const pendingSaves = Array.from(answerSavePromises.current.values());
      const saveResults = await Promise.all(pendingSaves);
      if (!isCurrentFinalization()) return;
      if (saveResults.some((saved) => !saved)) {
        toast({
          title: "Submission failed",
          description: "An answer could not be saved. Please retry the unsaved answer before submitting.",
          variant: "destructive",
        });
        return;
      }

      const { data, error } = await supabase.functions.invoke("live-quiz", {
        body: { action: "finalize", room_id: requestRoomId },
      });
      if (!isCurrentFinalization()) return;
      if (error) throw new Error(await getFunctionErrorMessage(error, "Your quiz could not be submitted."));
      if (data?.error) throw new Error(data.error);
      setHasSubmitted(true);
      toast({
        title: "Quiz submitted!",
        description: `Your final score is ${data?.result?.score ?? 0} points. Waiting for the other players.`,
      });
      await refreshRoom();
    } catch (error: unknown) {
      if (isCurrentFinalization()) {
        toast({ title: "Submission failed", description: errorMessage(error, "Please try again."), variant: "destructive" });
      }
    } finally {
      if (isCurrentFinalization()) {
        submissionInProgress.current = false;
        setSubmittingQuiz(false);
      }
    }
  };

  const endRoomForEveryone = async () => {
    if (
      !room ||
      !user ||
      !isHost ||
      !roomCode ||
      room.status !== "live" ||
      roomCodeRef.current !== roomCode ||
      activeRoomId.current !== room.id ||
      activeRoomCode.current !== roomCode ||
      endingRoom
    ) return;

    const requestRoomId = room.id;
    const requestRoomCode = roomCode;
    const requestRoomGeneration = roomGeneration.current;
    const isCurrentEndRequest = () =>
      activeRoomId.current === requestRoomId &&
      activeRoomCode.current === requestRoomCode &&
      roomCodeRef.current === requestRoomCode &&
      roomGeneration.current === requestRoomGeneration;

    setEndingRoom(true);
    try {
      const { data, error } = await supabase.functions.invoke("live-quiz", {
        body: { action: "end_now", room_id: requestRoomId },
      });

      if (!isCurrentEndRequest()) return;
      if (error) throw new Error(await getFunctionErrorMessage(error, "The quiz could not be ended."));
      if (data?.error) throw new Error(data.error);

      setShowEndRoomConfirm(false);
      toast({
        title: "Quiz ended",
        description: "The quiz has ended for everyone and all saved answers have been scored.",
      });
      await refreshRoom();
    } catch (error: unknown) {
      if (isCurrentEndRequest()) {
        toast({
          title: "Could not end quiz",
          description: errorMessage(error, "Please try again."),
          variant: "destructive",
        });
      }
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
    const hostOnlyView = hostOnlyResults || isHostOnly;
    const sorted = participants
      .filter((participant) => !hostOnlyView || participant.user_id !== user?.id)
      .sort((a, b) => b.score - a.score);
    const winner = sorted[0];
    const myRank = hostOnlyView ? 0 : sorted.findIndex((p) => p.user_id === user?.id) + 1;
    const myScore = hostOnlyView ? null : sorted.find((p) => p.user_id === user?.id)?.score ?? 0;
    const isChampion = Boolean(!hostOnlyView && winner && winner.user_id === user?.id);
    const resultSubject = room.quiz_type === "examination" && room.examination
      ? `${room.examination}${room.exam_year ? ` ${room.exam_year}` : ""} · ${room.subject}`
      : `General quiz · ${room.subject}`;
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

            {winner && !(hostOnlyView && winner.user_id === user?.id) && (
              <div className="quiz-results-champion-card">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="quiz-results-crown"><Crown className="h-5 w-5" /></div>
                  <div className="min-w-0 text-left">
                    <p className="text-xs font-bold uppercase tracking-[0.16em] text-primary">Quiz champion</p>
                    <p className="truncate text-lg font-extrabold">{winner.display_name}{isChampion ? " · You" : ""}</p>
                  </div>
                </div>
                <p className="shrink-0 text-xl font-extrabold text-primary">{winner.score}<span className="ml-1 text-xs font-semibold">pts</span></p>
              </div>
            )}

            <div className="quiz-results-stats">
              {hostOnlyView ? (
                <>
                  <div><span>Players</span><strong>{sorted.length}</strong></div>
                  <div><span>Questions</span><strong>{questions.length}</strong></div>
                  <div><span>Highest score</span><strong>{winner?.score ?? "—"}{winner && <small> pts</small>}</strong></div>
                </>
              ) : (
                <>
                  <div><span>Your score</span><strong>{myScore} <small>pts</small></strong></div>
                  <div><span>Your place</span><strong>{myRank > 0 ? `#${myRank}` : "—"} <small>{sorted.length ? `/ ${sorted.length}` : ""}</small></strong></div>
                  <div>
                    <span>Correct answers</span>
                    <strong>
                      {quizResultStats
                        ? `${quizResultStats.correct} / ${quizResultStats.total}`
                        : resultStatsLoading
                          ? "Loading…"
                          : "—"}
                    </strong>
                  </div>
                </>
              )}
            </div>
          </section>

          <section className="quiz-results-leaderboard">
            <div className="quiz-results-section-heading">
              <div><p className="text-xs font-bold uppercase tracking-[0.16em] text-primary">Final standings</p><h2 className="text-lg font-extrabold">Leaderboard</h2></div>
              <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-bold text-primary">{sorted.length} players</span>
            </div>
            <div className="mb-3 grid grid-cols-2 gap-2">
              <Card className="rounded-2xl border-border/60 shadow-none"><CardContent className="p-3"><p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Highest score</p><p className="mt-1 truncate text-sm font-extrabold">{sorted[0]?.display_name || "—"}</p><p className="text-xs font-semibold text-primary">{sorted[0]?.score ?? 0} pts</p></CardContent></Card>
              <Card className="rounded-2xl border-border/60 shadow-none"><CardContent className="p-3"><p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Lowest score</p><p className="mt-1 truncate text-sm font-extrabold">{sorted[sorted.length - 1]?.display_name || "—"}</p><p className="text-xs font-semibold text-muted-foreground">{sorted[sorted.length - 1]?.score ?? 0} pts</p></CardContent></Card>
            </div>
            <div className="quiz-results-player-list space-y-2">
              {sorted.map((p, i) => (
                <Card key={p.id} className={cn("quiz-results-player overflow-hidden rounded-2xl border-border/60 shadow-none", i === 0 && "quiz-results-player-winner", !hostOnlyView && p.user_id === user?.id && "quiz-results-player-self")}>
                  <CardContent className="flex min-w-0 items-center gap-3 p-3 sm:p-4">
                    <div className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-extrabold", i === 0 ? "bg-primary text-primary-foreground" : "bg-secondary text-foreground")}>
                      {i === 0 ? <Crown className="h-5 w-5" /> : i + 1}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold">{p.display_name} {!hostOnlyView && p.user_id === user?.id && "(You)"}</p>
                      {i === 0 && !(hostOnlyView && p.user_id === user?.id) && <span className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-primary"><Crown className="h-3 w-3" /> Champion</span>}
                      {!hostOnlyView && p.user_id === user?.id && <span className="mt-0.5 block text-[10px] font-semibold text-primary">Your result</span>}
                    </div>
                    <p className="shrink-0 text-sm font-extrabold tabular-nums text-primary">{p.score} pts</p>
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
        </main>
        </div>
        <div className="quiz-results-mobile">
          {hostOnlyResults && (
            <section className="mx-auto w-full max-w-xl space-y-4">
              <Card className="rounded-3xl border-border/60 shadow-sm">
                <CardContent className="space-y-2 p-5 text-center">
                  <p className="text-xs font-bold uppercase tracking-[0.16em] text-primary">Host results</p>
                  <h2 className="text-2xl font-extrabold">Final standings</h2>
                  <p className="text-sm text-muted-foreground">{resultSubject} · {questions.length} questions · {sorted.length} players</p>
                  {winner && <p className="pt-2 text-lg font-bold">{winner.display_name} won with {winner.score} points.</p>}
                </CardContent>
              </Card>
              <div className="space-y-2">
                {sorted.map((participant, index) => (
                  <Card key={participant.id} className="rounded-2xl border-border/60 shadow-none">
                    <CardContent className="flex items-center gap-3 p-4">
                      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 font-extrabold text-primary">{index + 1}</span>
                      <span className="min-w-0 flex-1 truncate font-semibold">{participant.display_name}</span>
                      <span className="font-extrabold tabular-nums text-primary">{participant.score} pts</span>
                    </CardContent>
                  </Card>
                ))}
              </div>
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
                profileName={resultProfileName || participants.find((p) => p.user_id === user?.id)?.display_name || ""}
                referralCode={resultReferralCode}
                correct={quizResultStats.correct}
                total={quizResultStats.total}
                rank={myRank || 1}
                participantCount={participants.length}
                bestScoreThisWeek={null}
                secondsUsed={quizResultStats.secondsUsed}
                weakestTopic={quizResultStats.weakestTopic}
                rematchAvailable={isHost && participants.length > 0}
                rematchLoading={rematchLoading}
                onRematch={() => void handleRematch()}
                onCreateAnother={() => navigate("/live-quiz")}
                onDashboard={() => navigate("/dashboard")}
              />
              <section className="mx-auto mt-4 w-full max-w-xl space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <Card className="rounded-2xl border-border/60 shadow-none"><CardContent className="p-3"><p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Highest score</p><p className="mt-1 truncate text-sm font-extrabold">{sorted[0]?.display_name || "—"}</p><p className="text-xs font-semibold text-primary">{sorted[0]?.score ?? 0} pts</p></CardContent></Card>
                  <Card className="rounded-2xl border-border/60 shadow-none"><CardContent className="p-3"><p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Lowest score</p><p className="mt-1 truncate text-sm font-extrabold">{sorted[sorted.length - 1]?.display_name || "—"}</p><p className="text-xs font-semibold text-muted-foreground">{sorted[sorted.length - 1]?.score ?? 0} pts</p></CardContent></Card>
                </div>
                <h3 className="text-sm font-extrabold">Final leaderboard</h3>
                {sorted.map((participant, index) => (
                  <Card key={participant.id} className="rounded-2xl border-border/60 shadow-none">
                    <CardContent className="flex items-center gap-3 p-3">
                      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-xs font-extrabold text-primary">{index + 1}</span>
                      <span className="min-w-0 flex-1 truncate text-sm font-semibold">{participant.display_name}{participant.user_id === user?.id ? " · You" : ""}</span>
                      <span className="text-sm font-extrabold tabular-nums text-primary">{participant.score} pts</span>
                    </CardContent>
                  </Card>
                ))}
              </section>
            </>
          )}
          {!hostOnlyResults && !quizResultStats && (
            <div className="quiz-results-mobile-load-state" role={resultStatsError ? "alert" : "status"}>
              <p>{resultStatsLoading ? "Loading your quiz results… Please wait." : "Your quiz results could not be loaded."}</p>
              {resultStatsError && <p className="quiz-results-mobile-load-error">{resultStatsError}</p>}
              {resultStatsLoading && <div className="animate-spin h-7 w-7 rounded-full border-4 border-primary border-t-transparent" aria-label="Loading" />}
              {resultStatsError && <Button variant="outline" disabled={resultStatsLoading} onClick={retryResultDetails}>Try again</Button>}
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
                  <Card key={p.id} className="rounded-2xl border-border/60 shadow-none">
                    <CardContent className="flex min-w-0 items-center gap-3 p-3">
                      <div className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-extrabold", p.user_id === room.host_id ? "bg-primary/10 text-primary" : "bg-secondary text-foreground")}>
                        {p.display_name[0]?.toUpperCase() || "?"}
                      </div>
                      <p className="min-w-0 flex-1 truncate text-sm font-semibold">{p.display_name}</p>
                      {p.user_id === room.host_id ? <span className="rounded-full bg-primary/10 px-2.5 py-1 text-[10px] font-bold text-primary">HOST</span> : <span className="text-xs text-muted-foreground">Player {index + 1}</span>}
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

  // LIVE QUIZ
  if (!currentQuestion) return null;
  const progress = ((currentQ + 1) / questions.length) * 100;
  const timerPercent = room.duration_seconds > 0 ? (timeLeft / room.duration_seconds) * 100 : 0;
  const sorted = [...participants].sort((a, b) => b.score - a.score);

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
            {isHost && room.status === "live" && (
            <Button
              variant="destructive"
              size="sm"
              className="rounded-xl text-xs"
              onClick={() => setShowEndRoomConfirm(true)}
              disabled={endingRoom}
            >
              End for everyone
            </Button>
          )}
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
        {participants.map((participant) => (
          <div key={participant.id} className="flex shrink-0 items-center gap-1.5 rounded-full border bg-card px-2 py-1">
            <span className={cn("flex h-7 w-7 items-center justify-center rounded-full text-[10px] font-extrabold", participant.is_submitted ? "bg-[hsl(var(--success))]/15 text-[hsl(var(--success))]" : "bg-primary/10 text-primary")}>
              {participant.display_name.trim().split(/\\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase()}
            </span>
            <span className="max-w-[92px] truncate text-[11px] font-semibold">{participant.display_name}{participant.user_id === user?.id ? " · You" : ""}</span>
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

        {isHostOnly ? (
          <div className="rounded-2xl border border-primary/20 bg-primary/5 p-4">
            <p className="text-sm font-bold">You are managing this quiz.</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Host participation is off. You can manage the quiz and monitor players, but cannot answer or submit a player's quiz.
            </p>
          </div>
        ) : (
          <div className="quiz-live-answer-section space-y-2">
            <p className="quiz-live-answer-label px-1 text-xs font-bold uppercase tracking-[0.14em] text-muted-foreground">Choose your answer</p>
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
        )}

        {/* Result feedback */}
        <AnimatePresence>
          {showResult && (
            <motion.div className="quiz-live-result space-y-2" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
              {selectedOption === currentQuestion.correct_answer ? (
                <div className="rounded-2xl border border-[hsl(var(--success))]/20 bg-[hsl(var(--success))]/10 p-4">
                  <p className="text-sm font-semibold text-[hsl(var(--success))]">Correct! {currentQuestion.exam_hint || MOTIVATIONAL[Math.floor(Math.random() * MOTIVATIONAL.length)]}</p>
                </div>
              ) : (
                <div className="rounded-2xl border border-destructive/20 bg-destructive/10 p-4">
                  <p className="text-sm font-semibold text-destructive">Not quite. {currentQuestion.exam_hint || `The correct answer is ${currentQuestion.correct_answer}.`}</p>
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
                <div key={participant.id} className={cn("flex items-center gap-2 rounded-xl px-2.5 py-2", participant.user_id === user?.id ? "bg-primary/10 ring-1 ring-primary/20" : "bg-secondary/50")}>
                  <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-extrabold", index === 0 ? "bg-primary text-primary-foreground" : "bg-background text-muted-foreground")}>{index + 1}</span>
                  <span className="min-w-0 flex-1 truncate text-xs font-semibold">{participant.display_name}{participant.user_id === user?.id ? " · You" : ""}</span>
                  <span className="shrink-0 text-xs font-extrabold tabular-nums text-primary">{participant.score} pts</span>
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
          </CardContent>
        </Card>
      </aside>
    </main>
    </div>
    {typeof document !== "undefined" && createPortal(
      <div className="quiz-live-advance-bar">
        <div className="quiz-live-advance-inner">
          {isHostOnly ? (
            <p className="quiz-live-advance-waiting">
              You are hosting this quiz — participants are playing independently.
            </p>
          ) : hasSubmitted ? (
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
    <AlertDialog
      open={showEndRoomConfirm}
      onOpenChange={(open) => !endingRoom && setShowEndRoomConfirm(open)}
    >
      <AlertDialogContent className="w-[calc(100%-2rem)] max-w-md rounded-2xl">
        <AlertDialogHeader>
          <AlertDialogTitle>End quiz for everyone?</AlertDialogTitle>
          <AlertDialogDescription>
            This will immediately end the quiz for all participants.
            Everyone's saved answers will be scored and locked. Players
            who have not submitted will not be able to continue.
            This action cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="gap-2">
          <AlertDialogCancel disabled={endingRoom} className="mt-0 rounded-xl">
            Continue quiz
          </AlertDialogCancel>
          <AlertDialogAction
            disabled={endingRoom}
            onClick={(event) => {
              event.preventDefault();
              void endRoomForEveryone();
            }}
            className="rounded-xl bg-destructive text-destructive-foreground hover:bg-destructive/90"
          >
            {endingRoom ? "Ending quiz..." : "End for everyone"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    </>
  );
};
export default QuizRoom;
