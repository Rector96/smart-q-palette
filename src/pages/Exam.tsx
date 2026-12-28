import { useEffect, useState, useMemo, useRef, useCallback } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { type QuestionWithShuffledOptions, getMotivationalMessage, getLearningTip, shouldShowTip } from "@/lib/questionEngine";
import { cleanQuestionExplanation, summarizeQuestionExplanation } from "@/lib/questionExplanation";
import { buildPracticeFeedbackAnnouncement, buildQuestionAnnouncement } from "@/lib/exam-read-aloud";
import { SUBJECTS } from "@/lib/subjects";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  ArrowLeft, ArrowRight, Flag, Clock, Check, CheckCircle2, XCircle,
  BookOpen, Send, Loader2, Share2, X, Shuffle, MoreHorizontal, ChevronDown, ListOrdered, Volume2, VolumeX
} from "lucide-react";
import ScientificCalculator from "@/components/ScientificCalculator";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { motion, AnimatePresence } from "framer-motion";
import ReactMarkdown from "react-markdown";
import OnboardingTour, { CBT_TOUR_STEPS, CBT_TOUR_STORAGE_KEY, useOnboardingTour } from "@/components/OnboardingTour";
import SubscriptionModal from "@/components/SubscriptionModal";
import Logo from "@/components/Logo";
import ExamSubmitOverlay from "@/components/ExamSubmitOverlay";
import StudyRoomScene from "@/components/StudyRoomScene";
import { useOnlinePresence } from "@/hooks/useOnlinePresence";
import "./Exam.css";

const normalizeSubjectKey = (value?: string | null) =>
  (value || "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");

const Exam = () => {
  const [searchParams] = useSearchParams();
  const mode = searchParams.get("mode") || "practice";
  const focusTopic = searchParams.get("topic")?.trim() || "";
  const useSdashApi = searchParams.get("provider") === "sdashapi" && !focusTopic;
  const startImmediately = searchParams.get("start") === "true";
  const adaptivePractice = searchParams.get("adaptive") === "true" && (mode === "practice" || mode === "revision");
  const examination = searchParams.get("examination") || "";
  const yearParam = searchParams.get("year") || "all";
  const selectedYear = yearParam === "all" ? null : Number(yearParam);
  const subjectsParam = searchParams.get("subjects") || "";
  const timerParam = searchParams.get("timer");
  const shareCode = searchParams.get("share");
  const subjects = subjectsParam.split(",").filter(Boolean);
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();
  const cbtTour = useOnboardingTour(CBT_TOUR_STORAGE_KEY);

  const questionCountParam = searchParams.get("count");
  const countsParam = searchParams.get("counts");
  const customDuration = timerParam ? Number(timerParam) * 60 : 60 * 60;
  const requestedCount = questionCountParam ? Number(questionCountParam) : 60;
  const requestedDurationMinutes = mode === "cbt" || mode === "mock"
    ? (timerParam ? Number(timerParam) : 60)
    : 0;
  let subjectQuestionCounts: Record<string, number> = {};
  try {
    const parsedCounts: unknown = countsParam ? JSON.parse(countsParam) : null;
    if (parsedCounts && typeof parsedCounts === "object" && !Array.isArray(parsedCounts)) {
      subjectQuestionCounts = Object.fromEntries(Object.entries(parsedCounts).map(([subject, count]) => [subject, Number(count)]));
    }
  } catch {
    subjectQuestionCounts = {};
  }
  if (!Object.keys(subjectQuestionCounts).length && subjects.length === 1) {
    subjectQuestionCounts[subjects[0]] = requestedCount;
  }

  const [questions, setQuestions] = useState<QuestionWithShuffledOptions[]>([]);
  const [preparationStep, setPreparationStep] = useState(0);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [flagged, setFlagged] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(startImmediately);
  const [instructionsAccepted, setInstructionsAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submissionComplete, setSubmissionComplete] = useState(false);
  const [showResult, setShowResult] = useState(false);
  const [expandedExplanationId, setExpandedExplanationId] = useState<string | null>(null);
  const [timeLeft, setTimeLeft] = useState(customDuration);
  const [passageFontSize, setPassageFontSize] = useState(16);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [showNav, setShowNav] = useState(false);
  const [readAloudEnabled, setReadAloudEnabled] = useState(true);
  const handleCBTTourStepChange = useCallback((step: number) => setShowNav(step === 4), []);
  const [showSubscription, setShowSubscription] = useState(false);
  const [showConfirmSubmit, setShowConfirmSubmit] = useState(false);
  const [trialBlocked, setTrialBlocked] = useState(false);
  const [activeSubject, setActiveSubject] = useState(subjects[0] || "");
  const [subjectQuestionIndexes, setSubjectQuestionIndexes] = useState<Record<string, number>>({});
  const [profileName, setProfileName] = useState("");
  const timerRef = useRef<ReturnType<typeof window.setInterval> | null>(null);
  const deadlineRef = useRef<number | null>(null);
  const answersRef = useRef<Record<string, string>>({});
  const practiceFeedbackPendingRef = useRef<Set<string>>(new Set());
  const submitRef = useRef<() => Promise<void>>(async () => {});
  const submittingRef = useRef(false);
  const pendingSubmitRef = useRef(false);
  const startRequestPendingRef = useRef(false);
  const startRequestStorageKeyRef = useRef<string | null>(null);
  const draftStorageKeyRef = useRef<string | null>(null);
  const draftRestoredSessionRef = useRef<string | null>(null);
  const startTimeRef = useState<number>(Date.now());
  const questionStartRef = useState<number>(Date.now());
  const feedbackRef = useRef<HTMLParagraphElement | null>(null);
  const explanationRef = useRef<HTMLDivElement | null>(null);
  const questionCardRef = useRef<HTMLDivElement | null>(null);
  const oneMinuteWarningShownRef = useRef(false);
  answersRef.current = answers;

  const isTimed = mode === "cbt" || mode === "mock";
  const isPractice = mode === "practice" || mode === "revision";
  const hasMultipleSubjects = subjects.length > 1;
  useOnlinePresence("exam", subjects.join(", "));

  // Group questions by subject
  const questionsBySubject = useMemo(() => {
    const grouped: Record<string, QuestionWithShuffledOptions[]> = {};
    const subjectByKey = new Map<string, string>();
    subjects.forEach((subject) => {
      grouped[subject] = [];
      subjectByKey.set(normalizeSubjectKey(subject), subject);
    });
    questions.forEach((question) => {
      const matchedSubject = subjectByKey.get(normalizeSubjectKey(question.subject));
      const targetSubject = matchedSubject || subjects[0];
      if (targetSubject) grouped[targetSubject].push(question);
    });
    return grouped;
  }, [questions, subjects]);

  // Current filtered questions for active subject tab
  const displayedQuestions = hasMultipleSubjects ? (questionsBySubject[activeSubject] || []) : questions;
  const globalIndex = hasMultipleSubjects
    ? questions.indexOf(displayedQuestions[currentIndex])
    : currentIndex;

  useEffect(() => {
    if (!user) return;
    const checkTrial = async () => {
      const { data: profile } = await supabase
        .from("profiles")
        .select("full_name")
        .eq("user_id", user.id)
        .single();
      if (profile?.full_name) setProfileName(profile.full_name);
      // The exam session is created only after the student accepts the instructions.
    };
    checkTrial();
  }, [user]);

  const loadQuestions = async () => {
    if (!user || startRequestPendingRef.current) return;
    startRequestPendingRef.current = true;
    setLoading(true);
    setPreparationStep(0);
    const preparationStartedAt = Date.now();
    const connectingStepTimeout = window.setTimeout(() => setPreparationStep((step) => Math.max(step, 1)), 350);
    let examStartedSuccessfully = false;
    let sessionDurationSeconds = customDuration;
    let restoredExamDraft = false;
    const startProvider = useSdashApi ? "sdashapi" : "local";
    const startConfiguration = JSON.stringify({
      provider: startProvider, subjects, mode, subjectQuestionCounts,
      duration: isTimed ? customDuration : 0, examination, year: selectedYear,
      adaptive: adaptivePractice, topic: focusTopic,
    });
    const startStorageKey = `rockcbt:exam-start:${user.id}:${startProvider}:${startConfiguration}`;
    startRequestStorageKeyRef.current = startStorageKey;
    const draftStorageKey = `${startStorageKey}:draft`;
    draftStorageKeyRef.current = draftStorageKey;
    let requestId = localStorage.getItem(startStorageKey);
    if (!requestId) {
      requestId = crypto.randomUUID();
      localStorage.setItem(startStorageKey, requestId);
    }
    try {
      const { data, error } = useSdashApi
        ? await supabase.functions.invoke("sdashapi-start", {
            body: {
              requestId,
              subjects,
              mode: mode === "revision" ? "practice" : mode,
              subjectQuestionCounts,
              durationSeconds: isTimed ? customDuration : 0,
              examination,
              year: selectedYear,
            },
          })
        : await supabase.functions.invoke("cbt-start", {
            body: { requestId, subjects, mode, count: requestedCount, counts: subjectQuestionCounts, duration_seconds: customDuration, examination, year: selectedYear, adaptive: adaptivePractice, topic: focusTopic },
          });
      let responseData = data;
      if (error && !responseData && error.context instanceof Response) {
        try {
          responseData = await error.context.clone().json();
        } catch {
          // Use the SDK error message when the response body is not valid JSON.
        }
      }
      const startedSessionId = useSdashApi ? responseData?.sessionId : responseData?.session?.id;
      if (error || !startedSessionId || !Array.isArray(responseData?.questions)) {
        const message = responseData?.error || responseData?.message || error?.message || "We could not prepare your exam. Please try again.";
        if (message === "TRIAL_LIMIT_REACHED") {
          setTrialBlocked(true);
          setShowSubscription(true);
        } else {
          toast({ title: "Unable to start exam", description: message, variant: "destructive" });
        }
        setQuestions([]);
        setInstructionsAccepted(false);
        return;
      }
      const preparedQuestions: QuestionWithShuffledOptions[] = useSdashApi
        ? responseData.questions.map((question: { position: number; subject: string; question: string; passage?: string | null; options: Record<string, string>; image?: string | null }) => ({
            id: `sdashapi:${question.position}`,
            subject: question.subject,
            topic: "Past Questions",
            year: selectedYear,
            difficulty: "standard",
            question_text: question.question,
            options: Object.entries(question.options || {}).map(([label, text]) => ({ label, text, originalLabel: label })),
            explanation: null,
            passage: question.passage || null,
            diagram_url: question.image || null,
            question_type: "objective",
            exam_hint: null,
          }))
        : responseData.questions as QuestionWithShuffledOptions[];
      let restoredDraft: { sessionId?: string; answers?: Record<string, string>; flagged?: string[]; currentIndex?: number; activeSubject?: string; subjectQuestionIndexes?: Record<string, number>; questionTimeSpent?: Record<string, number>; deadline?: number; submitRequested?: boolean } | null = null;
      try {
        const rawDraft = localStorage.getItem(draftStorageKey);
        const parsed = rawDraft ? JSON.parse(rawDraft) : null;
        if (parsed && parsed.sessionId === startedSessionId && typeof parsed === "object") restoredDraft = parsed;
      } catch {
        localStorage.removeItem(draftStorageKey);
      }
      pendingSubmitRef.current = restoredDraft?.submitRequested === true;
      questionTimeSpentRef.current = restoredDraft?.questionTimeSpent && typeof restoredDraft.questionTimeSpent === "object"
        ? Object.fromEntries(Object.entries(restoredDraft.questionTimeSpent).filter(([, value]) => Number.isFinite(value) && Number(value) >= 0).map(([key, value]) => [key, Number(value)]))
        : {};
      activeQuestionTimingRef.current = { id: null, startedAt: Date.now() };
      setQuestions(preparedQuestions);
      if (restoredDraft) {
        const validIds = new Set(preparedQuestions.map((question) => question.id));
        const restoredAnswers = Object.fromEntries(Object.entries(restoredDraft.answers || {}).filter(([id, value]) => validIds.has(id) && typeof value === "string"));
        setAnswers(restoredAnswers);
        answersRef.current = restoredAnswers;
        setFlagged(new Set((restoredDraft.flagged || []).filter((id) => validIds.has(id))));
        setCurrentIndex(Number.isInteger(restoredDraft.currentIndex) ? Math.max(0, Math.min(Number(restoredDraft.currentIndex), preparedQuestions.length - 1)) : 0);
        if (restoredDraft.activeSubject && subjects.includes(restoredDraft.activeSubject)) setActiveSubject(restoredDraft.activeSubject);
        const restoredIndexes = Object.fromEntries(
          Object.entries(restoredDraft.subjectQuestionIndexes || {})
            .filter(([subject, index]) => subjects.includes(subject) && Number.isInteger(index) && Number(index) >= 0)
            .map(([subject, index]) => {
              const subjectQuestionCount = preparedQuestions.filter(
                (question) => normalizeSubjectKey(question.subject || subjects[0]) === normalizeSubjectKey(subject),
              ).length;
              return [subject, Math.min(Number(index), Math.max(0, subjectQuestionCount - 1))];
            }),
        );
        if (restoredDraft.activeSubject && !Number.isInteger(restoredIndexes[restoredDraft.activeSubject])) restoredIndexes[restoredDraft.activeSubject] = Number.isInteger(restoredDraft.currentIndex) ? Math.max(0, Number(restoredDraft.currentIndex)) : 0;
        setSubjectQuestionIndexes(restoredIndexes);
        draftRestoredSessionRef.current = startedSessionId;
      } else {
        setAnswers({});
        answersRef.current = {};
        setFlagged(new Set());
        setCurrentIndex(0);
        setActiveSubject(subjects[0] || "");
        setSubjectQuestionIndexes({});
        draftRestoredSessionRef.current = startedSessionId;
      }
      setSessionId(startedSessionId);
      const serverStartedAt = !useSdashApi && responseData.session?.started_at ? new Date(responseData.session.started_at).getTime() : Date.now();
      const savedDurationSeconds = useSdashApi ? Number(responseData.durationSeconds) : (Number(responseData.session?.allowed_duration_seconds) || customDuration);
      sessionDurationSeconds = savedDurationSeconds;
      deadlineRef.current = restoredDraft?.deadline && Number.isFinite(restoredDraft.deadline)
        ? Number(restoredDraft.deadline)
        : serverStartedAt + savedDurationSeconds * 1000;
      restoredExamDraft = Boolean(restoredDraft?.deadline && Number.isFinite(restoredDraft.deadline));
      oneMinuteWarningShownRef.current = false;
      setTimeLeft(Math.max(0, Math.ceil((deadlineRef.current - Date.now()) / 1000)));
      startTimeRef[1](Date.now());
      questionStartRef[1](Date.now());
      const loadingStepStartDelay = 650;
      const loadingStepRemaining = loadingStepStartDelay - (Date.now() - preparationStartedAt);
      if (loadingStepRemaining > 0) {
        await new Promise((resolve) => window.setTimeout(resolve, loadingStepRemaining));
      }
      setPreparationStep(2);
      examStartedSuccessfully = true;
    } catch (error) {
      console.error("Unable to start exam request:", error);
      setQuestions([]);
      setInstructionsAccepted(false);
      toast({
        title: "Connection problem",
        description: "We could not reach the exam service. Check your connection and try again.",
        variant: "destructive",
      });
    } finally {
      window.clearTimeout(connectingStepTimeout);
      const minimumLoadingTime = 1650;
      const remainingLoadingTime = minimumLoadingTime - (Date.now() - preparationStartedAt);
      if (remainingLoadingTime > 0) {
        await new Promise((resolve) => window.setTimeout(resolve, remainingLoadingTime));
      }
      if (examStartedSuccessfully) {
        setPreparationStep(3);
        await new Promise((resolve) => window.setTimeout(resolve, 350));
        if (useSdashApi && isTimed && !restoredExamDraft) {
          deadlineRef.current = Date.now() + sessionDurationSeconds * 1000;
          setTimeLeft(sessionDurationSeconds);
        }
      }
      setLoading(false);
      startRequestPendingRef.current = false;
    }
  };

  // If the page is refreshed during an active exam, reopen the existing
  // idempotent server session and restore its locally saved draft instead of
  // sending the student back through the instruction screen.
  const autoRestoreAttemptedRef = useRef(false);
  useEffect(() => {
    if (!user || autoRestoreAttemptedRef.current || sessionId || trialBlocked) return;
    if (startImmediately) {
      autoRestoreAttemptedRef.current = true;
      setInstructionsAccepted(true);
      void loadQuestions();
      return;
    }
    if (loading) return;
    const startProvider = useSdashApi ? "sdashapi" : "local";
    const startConfiguration = JSON.stringify({
      provider: startProvider, subjects, mode, subjectQuestionCounts,
      duration: isTimed ? customDuration : 0, examination, year: selectedYear,
      adaptive: adaptivePractice, topic: focusTopic,
    });
    const startStorageKey = `rockcbt:exam-start:${user.id}:${startProvider}:${startConfiguration}`;
    const draftStorageKey = `${startStorageKey}:draft`;
    try {
      const rawDraft = localStorage.getItem(draftStorageKey);
      const draft = rawDraft ? JSON.parse(rawDraft) : null;
      if (!draft || typeof draft.sessionId !== "string" || !draft.sessionId) return;
      autoRestoreAttemptedRef.current = true;
      setInstructionsAccepted(true);
      void loadQuestions();
    } catch (error) {
      console.warn("Could not inspect the saved exam recovery draft:", error);
    }
  }, [user, sessionId, loading, trialBlocked, startImmediately, useSdashApi, subjectsParam, mode, countsParam, questionCountParam, timerParam, examination, yearParam, adaptivePractice, focusTopic]);

  useEffect(() => {
    if (!sessionId || submitting || submissionComplete) return;

    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };

    window.addEventListener("beforeunload", warnBeforeLeaving);
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving);
  }, [sessionId, submitting, submissionComplete]);

  useEffect(() => {
    if (!isTimed || loading || trialBlocked || !sessionId || !deadlineRef.current) return;

    const updateCountdown = () => {
      const deadline = deadlineRef.current;
      if (!deadline) return;
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setTimeLeft(remaining);
      if (remaining <= 60 && remaining > 0 && !oneMinuteWarningShownRef.current) {
        oneMinuteWarningShownRef.current = true;
        toast({ title: "⏰ 1 minute remaining!", description: "Your exam will be submitted automatically when the timer ends.", variant: "destructive" });
      }
      if (remaining <= 0) {
        if (timerRef.current) window.clearInterval(timerRef.current);
        timerRef.current = null;
        void submitRef.current();
      }
    };

    updateCountdown();
    timerRef.current = window.setInterval(updateCountdown, 250);
    window.addEventListener("focus", updateCountdown);
    document.addEventListener("visibilitychange", updateCountdown);

    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      timerRef.current = null;
      window.removeEventListener("focus", updateCountdown);
      document.removeEventListener("visibilitychange", updateCountdown);
    };
  }, [isTimed, loading, trialBlocked, sessionId]);

  const currentQuestion = hasMultipleSubjects ? displayedQuestions[currentIndex] : questions[currentIndex];
  const currentCorrectAnswer = currentQuestion?.correct_answer?.trim().toUpperCase();
  const correctOption = currentQuestion?.options.find(
    (option) => option.label.toUpperCase() === currentCorrectAnswer,
  );
  const selectedOption = currentQuestion?.options.find(
    (option) => option.label.toUpperCase() === answers[currentQuestion.id]?.toUpperCase(),
  );
  const fullExplanation = cleanQuestionExplanation(currentQuestion?.explanation);
  const conciseExplanation = summarizeQuestionExplanation(fullExplanation);
  const isExplanationExpanded = expandedExplanationId === currentQuestion?.id;
  const currentQuestionId = currentQuestion?.id;
  const currentQuestionPassage = currentQuestion?.passage;
  const currentQuestionText = currentQuestion?.question_text;
  const currentQuestionOptions = currentQuestion?.options;
  const questionAnnouncement = useMemo(
    () => currentQuestionId && currentQuestionOptions
      ? buildQuestionAnnouncement({
          question_text: currentQuestionText || "",
          passage: currentQuestionPassage,
          options: currentQuestionOptions,
        }, currentIndex + 1)
      : "",
    [currentIndex, currentQuestionId, currentQuestionOptions, currentQuestionPassage, currentQuestionText],
  );
  const practiceFeedbackAnnouncement = useMemo(() => {
    if (!isPractice || !showResult || !selectedOption || !correctOption || !currentQuestionId) return null;
    return {
      key: `${currentQuestionId}:${selectedOption.label.toUpperCase()}:${correctOption.label.toUpperCase()}`,
      text: buildPracticeFeedbackAnnouncement(selectedOption, correctOption, fullExplanation),
    };
  }, [correctOption, currentQuestionId, fullExplanation, isPractice, selectedOption, showResult]);
  const spokenFeedbackKeysRef = useRef(new Set<string>());
  const activeQuestionSpeechKeyRef = useRef<string | null>(null);
  const stopSpeechPlayback = useCallback(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }, []);
  const cancelSpeech = useCallback(() => {
    stopSpeechPlayback();
    spokenFeedbackKeysRef.current.clear();
    activeQuestionSpeechKeyRef.current = null;
  }, [stopSpeechPlayback]);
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
      cancelSpeech();
      activeQuestionSpeechKeyRef.current = null;
    }
    setReadAloudEnabled((enabled) => !enabled);
  };
  const startExam = () => {
    setInstructionsAccepted(true);
    setReadAloudEnabled(true);
    primeSpeechSynthesis();
    void loadQuestions();
  };
  const activeQuestionIdRef = useRef<string | null>(null);
  const questionTimeSpentRef = useRef<Record<string, number>>({});
  const activeQuestionTimingRef = useRef<{ id: string | null; startedAt: number }>({ id: null, startedAt: Date.now() });
  useEffect(() => {
    const now = Date.now();
    const previous = activeQuestionTimingRef.current;
    if (previous.id) {
      const elapsed = Math.max(0, now - previous.startedAt);
      questionTimeSpentRef.current[previous.id] = (questionTimeSpentRef.current[previous.id] || 0) + elapsed;
    }
    activeQuestionTimingRef.current = { id: currentQuestion?.id ?? null, startedAt: now };
  }, [currentQuestion?.id]);
  activeQuestionIdRef.current = currentQuestion?.id ?? null;

  useEffect(() => {
    if (!readAloudEnabled || submitting || submissionComplete) {
      cancelSpeech();
      activeQuestionSpeechKeyRef.current = null;
      return;
    }

    if (loading) return;
    if (!currentQuestionId || !questionAnnouncement) {
      cancelSpeech();
      activeQuestionSpeechKeyRef.current = null;
      return;
    }

    const questionSpeechKey = `${activeSubject}:${currentQuestionId}:${currentIndex}`;
    if (activeQuestionSpeechKeyRef.current === questionSpeechKey) return;

    cancelSpeech();
    activeQuestionSpeechKeyRef.current = questionSpeechKey;
    speakText(questionAnnouncement);
  }, [activeSubject, cancelSpeech, currentIndex, currentQuestionId, loading, questionAnnouncement, readAloudEnabled, speakText, submissionComplete, submitting]);

  useEffect(() => () => {
    cancelSpeech();
    activeQuestionSpeechKeyRef.current = null;
  }, [cancelSpeech]);

  useEffect(() => {
    if (!readAloudEnabled || !isPractice || submitting || submissionComplete || !practiceFeedbackAnnouncement) return;
    if (spokenFeedbackKeysRef.current.has(practiceFeedbackAnnouncement.key)) return;

    spokenFeedbackKeysRef.current.add(practiceFeedbackAnnouncement.key);
    stopSpeechPlayback();
    speakText(practiceFeedbackAnnouncement.text);
  }, [isPractice, practiceFeedbackAnnouncement, readAloudEnabled, speakText, stopSpeechPlayback, submissionComplete, submitting]);

  useEffect(() => {
    if (!sessionId || draftRestoredSessionRef.current !== sessionId || !draftStorageKeyRef.current || submissionComplete) return;
    const now = Date.now();
    const activeTiming = activeQuestionTimingRef.current;
    const savedQuestionTimes = { ...questionTimeSpentRef.current };
    if (activeTiming.id) {
      savedQuestionTimes[activeTiming.id] = (savedQuestionTimes[activeTiming.id] || 0) + Math.max(0, now - activeTiming.startedAt);
    }
    const draft = {
      sessionId,
      answers,
      flagged: [...flagged],
      currentIndex,
      activeSubject,
      subjectQuestionIndexes: { ...subjectQuestionIndexes, [activeSubject]: currentIndex },
      questionTimeSpent: savedQuestionTimes,
      deadline: deadlineRef.current,
      savedAt: now,
      submitRequested: pendingSubmitRef.current,
    };
    try {
      localStorage.setItem(draftStorageKeyRef.current, JSON.stringify(draft));
    } catch (error) {
      console.warn("Could not save the exam recovery draft:", error);
    }
  }, [sessionId, answers, flagged, currentIndex, activeSubject, subjectQuestionIndexes, currentQuestion?.id, submissionComplete]);
  const navigatorQuestions = hasMultipleSubjects ? displayedQuestions : questions;
  const totalQuestions = navigatorQuestions.length;
  const answeredCount = navigatorQuestions.filter((question) => answers[question.id]).length;

  const selectAnswer = (questionId: string, label: string) => {
    if (showResult && isPractice) return;
    if (isPractice && useSdashApi && practiceFeedbackPendingRef.current.has(questionId)) return;
    if (readAloudEnabled) stopSpeechPlayback();
    // Allow deselection by clicking same option
    if (answers[questionId] === label && !(isPractice && useSdashApi)) {
      setAnswers((prev) => {
        const next = { ...prev };
        delete next[questionId];
        return next;
      });
      return;
    }
    // Allow changing answer freely
    setAnswers((prev) => ({ ...prev, [questionId]: label }));
    if (isPractice && useSdashApi) {
      practiceFeedbackPendingRef.current.add(questionId);
      const position = Number(questionId.replace("sdashapi:", ""));
      void supabase.functions.invoke("sdashapi-practice-feedback", {
        body: { sessionId, position, selectedAnswer: label },
      }).then(({ data, error }) => {
        const feedback = data?.feedback;
        const returnedCorrectAnswer = typeof feedback?.correct_answer === "string"
          ? feedback.correct_answer.trim().toUpperCase()
          : "";
        const answeredQuestion = questions.find((question) => question.id === questionId);
        const hasValidCorrectAnswer = answeredQuestion?.options.some(
          (option) => option.label.toUpperCase() === returnedCorrectAnswer,
        );
        if (error || data?.ok !== true || !feedback || !hasValidCorrectAnswer) {
          toast({
            title: "Feedback unavailable",
            description: data?.message || "Your selection remains visible, but the correct answer and explanation could not be loaded. Select your answer again to retry.",
          });
          return;
        }
        setQuestions((current) => current.map((question) => question.id === questionId
          ? {
              ...question,
              correct_answer: returnedCorrectAnswer,
              explanation: typeof feedback.solution === "string" ? feedback.solution : null,
            }
          : question));
        if (activeQuestionIdRef.current === questionId) setShowResult(true);
      }).catch(() => {
        toast({
          title: "Feedback unavailable",
          description: "Your selection remains visible, but the correct answer and explanation could not be loaded. Select your answer again to retry.",
        });
      }).finally(() => {
        practiceFeedbackPendingRef.current.delete(questionId);
      });
    } else if (isPractice) {
      const answeredQuestion = questions.find((question) => question.id === questionId);
      const correctAnswer = answeredQuestion?.correct_answer?.trim().toUpperCase();
      const hasValidCorrectAnswer = answeredQuestion?.options.some(
        (option) => option.label.toUpperCase() === correctAnswer,
      );
      if (hasValidCorrectAnswer) {
        setShowResult(true);
      } else {
        toast({
          title: "Feedback unavailable",
          description: "The correct answer is missing for this question, so your response could not be checked.",
        });
      }
    }
  };

  useEffect(() => {
    if (!isPractice || !showResult || !currentQuestion) return;
    const frame = window.requestAnimationFrame(() => {
      (explanationRef.current || feedbackRef.current)?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [isPractice, showResult, currentQuestion?.id]);

  const toggleFlag = () => {
    if (!currentQuestion) return;
    const newFlagged = new Set(flagged);
    if (newFlagged.has(currentQuestion.id)) newFlagged.delete(currentQuestion.id);
    else newFlagged.add(currentQuestion.id);
    setFlagged(newFlagged);
  };

  const shuffleQuestionSet = () => {
    if (questions.length < 2) return;
    cancelSpeech();
    const shuffled = [...questions];
    for (let index = shuffled.length - 1; index > 0; index--) {
      const swapIndex = Math.floor(Math.random() * (index + 1));
      [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
    }
    setQuestions(shuffled);
    setCurrentIndex(0);
    setShowResult(false);
    setShowNav(false);
    questionStartRef[1](Date.now());
    toast({ title: "Questions shuffled", description: "Your question order has been mixed. Your saved answers are kept." });
  };

  const goToQuestion = (index: number) => {
    cancelSpeech();
    questionStartRef[1](Date.now());
    if (hasMultipleSubjects) setSubjectQuestionIndexes((previous) => ({ ...previous, [activeSubject]: index }));
    setCurrentIndex(index);
    setShowResult(false);
    setShowNav(false);
  };

  const switchSubject = (subject: string) => {
    if (subject === activeSubject) return;
    cancelSpeech();
    setSubjectQuestionIndexes((previous) => ({ ...previous, [activeSubject]: currentIndex }));
    setActiveSubject(subject);
    setCurrentIndex(subjectQuestionIndexes[subject] ?? 0);
    questionStartRef[1](Date.now());
    setShowResult(false);
    setShowNav(false);
  };

  const moveQuestion = (direction: -1 | 1) => {
    if (direction === 1 && currentIndex < totalQuestions - 1) {
      goToQuestion(currentIndex + 1);
      return;
    }
    if (direction === -1 && currentIndex > 0) {
      goToQuestion(currentIndex - 1);
      return;
    }

    const subjectIndex = subjects.indexOf(activeSubject);
    const adjacentSubject = subjects[subjectIndex + direction];
    const adjacentQuestions = adjacentSubject ? questionsBySubject[adjacentSubject] || [] : [];
    if (!adjacentSubject || !adjacentQuestions.length) return;

    cancelSpeech();
    questionStartRef[1](Date.now());
    setSubjectQuestionIndexes((previous) => ({ ...previous, [activeSubject]: currentIndex }));
    setActiveSubject(adjacentSubject);
    setCurrentIndex(direction === 1 ? (subjectQuestionIndexes[adjacentSubject] ?? 0) : (subjectQuestionIndexes[adjacentSubject] ?? adjacentQuestions.length - 1));
    setShowResult(false);
    setShowNav(false);
  };

  const isFirstExamQuestion = subjects.indexOf(activeSubject) === 0 && currentIndex === 0;
  const isLastExamQuestion = subjects.indexOf(activeSubject) === subjects.length - 1
    && currentIndex === totalQuestions - 1;

  useEffect(() => {
    if (!currentQuestion || showConfirmSubmit || showSubscription || submitting) return;

    const handleExamKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
      ) return;

      if (event.altKey || event.ctrlKey || event.metaKey) return;

      if (event.key === "ArrowLeft" && !isFirstExamQuestion) {
        event.preventDefault();
        moveQuestion(-1);
        return;
      }

      if (event.key === "ArrowRight" && !isLastExamQuestion) {
        event.preventDefault();
        moveQuestion(1);
        return;
      }

      const answerIndex = "abcde".indexOf(event.key.toLowerCase());
      const option = answerIndex >= 0 ? currentQuestion.options[answerIndex] : undefined;
      if (option) {
        event.preventDefault();
        selectAnswer(currentQuestion.id, option.label);
      }
    };

    window.addEventListener("keydown", handleExamKeyDown);
    return () => window.removeEventListener("keydown", handleExamKeyDown);
  }, [currentQuestion, currentIndex, totalQuestions, answers, isPractice, showResult, showConfirmSubmit, showSubscription, submitting, isFirstExamQuestion, isLastExamQuestion, activeSubject, subjects, questionsBySubject]);

  const handleShare = async () => {
    if (!sessionId || !user) return;
    const code = Math.random().toString(36).substring(2, 8).toUpperCase();
    await supabase.from("shared_exams").insert({
      share_code: code,
      creator_id: user.id,
      session_id: sessionId,
      mode,
      subjects,
      timer_minutes: timerParam ? Number(timerParam) : null,
      examination,
      exam_year: selectedYear,
    });
    const url = `${window.location.origin}/s/${code}`;
    try {
      await navigator.clipboard.writeText(url);
      toast({ title: "Link copied! 🔗", description: `Short link: ${url}` });
    } catch {
      toast({ title: "Share link", description: url });
    }
  };

  const confirmAndSubmit = () => {
    // Allow submission even when every question is blank; the confirmation
    // dialog shows the unanswered count before the student confirms.
    cancelSpeech();
    setShowConfirmSubmit(true);
  };

  const handleSubmit = async () => {
    if (!user || !sessionId || submittingRef.current) return;
    pendingSubmitRef.current = true;
    if (draftStorageKeyRef.current) {
      try {
        const rawDraft = localStorage.getItem(draftStorageKeyRef.current);
        const draft = rawDraft ? JSON.parse(rawDraft) : {};
        localStorage.setItem(
          draftStorageKeyRef.current,
          JSON.stringify({
            ...draft,
            sessionId,
            answers: answersRef.current,
            submitRequested: true,
            savedAt: Date.now(),
          }),
        );
      } catch (error) {
        console.warn("Could not persist pending exam submission:", error);
      }
    }
    cancelSpeech();
    submittingRef.current = true;
    setShowConfirmSubmit(false);
    setSubmissionComplete(false);
    setSubmitting(true);
    if (timerRef.current) window.clearInterval(timerRef.current);
    timerRef.current = null;
    const submissionTime = Date.now();
    const activeTiming = activeQuestionTimingRef.current;
    if (activeTiming.id) {
      const elapsed = Math.max(0, submissionTime - activeTiming.startedAt);
      questionTimeSpentRef.current[activeTiming.id] = (questionTimeSpentRef.current[activeTiming.id] || 0) + elapsed;
      activeQuestionTimingRef.current = { ...activeTiming, startedAt: submissionTime };
    }
    const submission = useSdashApi
      ? questions.map((q) => ({
          position: Number(q.id.replace("sdashapi:", "")),
          selectedAnswer: answersRef.current[q.id] || null,
          timeSpentSeconds: Math.floor((questionTimeSpentRef.current[q.id] || 0) / 1000),
        }))
      : questions.map((q) => ({
          question_id: q.id,
          selected_answer: answersRef.current[q.id] || "X",
          time_spent_seconds: Math.floor((questionTimeSpentRef.current[q.id] || 0) / 1000),
        }));
    let submitData: { ok?: boolean; result?: unknown; error?: string; message?: string } | null = null;
    let submitError: unknown = null;
    try {
      const response = useSdashApi
        ? await supabase.functions.invoke("sdashapi-submit", { body: { sessionId, answers: submission } })
        : await supabase.functions.invoke("cbt-submit", { body: { session_id: sessionId, answers: submission } });
      submitData = response.data;
      submitError = response.error;
    } catch (error) {
      submittingRef.current = false;
      setSubmitting(false);
      toast({
        title: "Submission not completed",
        description: error instanceof Error ? error.message : "A network error interrupted submission. Please try again.",
        variant: "destructive",
      });
      return;
    }
    if (submitError || (useSdashApi ? !submitData?.ok : !submitData?.result)) {
      const submissionMessage = submitData?.error || submitData?.message || (submitError instanceof Error ? submitError.message : "");
      // A previous request may have reached the server even if the browser
      // lost its response. If the retry reports an already-submitted session,
      // take the student to the saved result instead of trapping them here.
      if (/already been submitted/i.test(submissionMessage)) {
        pendingSubmitRef.current = false;
        setSubmissionComplete(true);
        if (startRequestStorageKeyRef.current) localStorage.removeItem(startRequestStorageKeyRef.current);
        if (draftStorageKeyRef.current) localStorage.removeItem(draftStorageKeyRef.current);
        await import("./Results");
        navigate(`/results/${sessionId}`, { replace: true, state: { showSubmissionOverlay: true } });
        return;
      }
      submittingRef.current = false;
      setSubmitting(false);
      toast({
        title: "Submission not completed",
        description: submissionMessage || "Please try submitting again.",
        variant: "destructive",
      });
      return;
    }
    pendingSubmitRef.current = false;
    setSubmissionComplete(true);
    if (startRequestStorageKeyRef.current) localStorage.removeItem(startRequestStorageKeyRef.current);
        if (draftStorageKeyRef.current) localStorage.removeItem(draftStorageKeyRef.current);

    // Keep post-exam navigation independent of optional email delivery.
    await new Promise(r => setTimeout(r, 2000));
    await import("./Results");
    navigate(`/results/${sessionId}`, { replace: true, state: { showSubmissionOverlay: true } });
  };
  submitRef.current = handleSubmit;

  // A timed exam submission survives refresh and retries when connectivity returns.
  useEffect(() => {
    if (!sessionId || !pendingSubmitRef.current) return;
    const retryPendingSubmission = () => {
      if (navigator.onLine && pendingSubmitRef.current && !submittingRef.current) {
        void submitRef.current();
      }
    };
    window.addEventListener("online", retryPendingSubmission);
    retryPendingSubmission();
    return () => window.removeEventListener("online", retryPendingSubmission);
  }, [sessionId]);

  const formatTime = (seconds: number) => {
    const safeSeconds = Math.max(0, Math.floor(seconds));
    const minutes = Math.floor(safeSeconds / 60);
    const remainingSeconds = safeSeconds % 60;
    return `${minutes.toString().padStart(2, "0")}:${remainingSeconds.toString().padStart(2, "0")}`;
  };

  const getSubjectName = (id: string) => SUBJECTS.find(s => s.id === id)?.name || id;

  if (!instructionsAccepted && !sessionId && !trialBlocked && !startImmediately) {
    return (
      <div className="min-h-[100svh] bg-background flex items-center justify-center overflow-y-auto px-3 py-3 sm:min-h-[100dvh] sm:px-4 sm:py-6 [@media(orientation:landscape)_and_(max-height:500px)]:px-2 [@media(orientation:landscape)_and_(max-height:500px)]:py-1">
        <Card className="my-auto w-full max-w-4xl overflow-hidden border-border/60 shadow-xl">
          <CardContent className="grid grid-cols-1 gap-3 p-3 sm:grid-cols-2 sm:gap-4 sm:p-6 [@media(orientation:landscape)_and_(max-width:767px)]:grid-cols-2 [@media(orientation:landscape)_and_(max-width:767px)]:content-center [@media(orientation:landscape)_and_(max-height:500px)]:gap-2 [@media(orientation:landscape)_and_(max-height:500px)]:p-2">
            <div className="col-span-full grid gap-1.5 text-center [@media(orientation:landscape)]:grid-cols-[auto_minmax(0,1fr)] [@media(orientation:landscape)]:items-center [@media(orientation:landscape)]:gap-3 [@media(orientation:landscape)]:text-left">
              <Logo size="md" showText className="justify-center [@media(orientation:landscape)]:justify-start" />
              <div className="space-y-1">
                <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-primary">Official Computer-Based Examination</p>
                <h1 className="text-lg font-bold leading-tight sm:text-2xl [@media(orientation:landscape)_and_(max-height:500px)]:text-base">Welcome to your ROCKCBT {mode === "practice" ? "Practice" : mode === "mock" ? "Mock Examination" : "CBT Examination"}</h1>
                <p className="text-xs leading-snug text-muted-foreground sm:text-sm [@media(orientation:landscape)_and_(max-height:500px)]:text-[11px]">You are about to begin. Take a moment to read these instructions.</p>
              </div>
            </div>
            <div className="rounded-2xl border border-border/60 bg-card p-3 sm:p-4 space-y-2 [@media(orientation:landscape)_and_(max-height:500px)]:space-y-1 [@media(orientation:landscape)_and_(max-height:500px)]:p-2">
              <h2 className="text-sm font-semibold [@media(orientation:landscape)_and_(max-height:500px)]:text-xs">Before you proceed</h2>
              <ol className="list-decimal pl-5 space-y-1 text-xs leading-snug text-muted-foreground sm:space-y-2 sm:text-sm sm:leading-relaxed [@media(orientation:landscape)_and_(max-height:500px)]:space-y-0.5 [@media(orientation:landscape)_and_(max-height:500px)]:text-[11px] [@media(orientation:landscape)_and_(max-height:500px)]:leading-tight">
                <li>Read every question carefully and select the best answer.</li>
                <li>Use the question navigator to move between questions.</li>
                {hasMultipleSubjects && <li>Use the subject tabs to switch between your selected subjects.</li>}
                {isTimed ? <li>Your examination time begins only after you press Proceed to Examination. The timer covers the entire exam.</li> : <li>Practice has no countdown. Work through the questions at your own pace.</li>}
                <li>Review your answers before submitting your examination.</li>
              </ol>
            </div>
            <div className="rounded-2xl bg-primary/5 border border-primary/15 p-3 text-center flex flex-col justify-center sm:p-4 [@media(orientation:landscape)_and_(max-height:500px)]:p-2">
              <p className="text-sm font-semibold text-primary">Your preparation starts here.</p>
              <p className="mt-1 text-xs font-medium leading-snug sm:text-sm [@media(orientation:landscape)_and_(max-height:500px)]:text-[11px]">If you can beat it here, you can beat it on examination day.</p>
            </div>
            <div className="col-span-full grid grid-cols-1 gap-2 pt-0.5 sm:grid-cols-2">
              <Button className="h-11 w-full text-sm font-semibold touch-manipulation [@media(orientation:landscape)_and_(max-height:500px)]:h-9" disabled={loading} onClick={startExam}>
                Proceed to Examination
              </Button>
              <Button variant="ghost" className="h-10 w-full touch-manipulation sm:h-11 [@media(orientation:landscape)_and_(max-height:500px)]:h-9" onClick={() => navigate("/dashboard")}>Return to Dashboard</Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (loading) {
    const preparationProgress = [0, 40, 80, 100][preparationStep];
    const preparationItems = [
      `Connecting to ${examination || "exam"} question bank`,
      `Loading ${requestedCount} ${subjects.map(getSubjectName).join(", ") || "exam"} (${yearParam}) questions`,
      requestedDurationMinutes === 0
        ? "Initializing untimed CBT workspace..."
        : `Initializing ${requestedDurationMinutes}-minute CBT timer & interface...`,
    ];

    return (
      <StudyRoomScene>
        <section className="w-full max-w-md rounded-2xl border border-slate-100 bg-white p-6 text-center shadow-lg sm:p-8" aria-live="polite">
          <div className="relative mx-auto mb-5 flex h-16 w-16 items-center justify-center">
            <div className="absolute inset-0 rounded-full border-[3px] border-blue-100 border-t-blue-600 animate-spin" />
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-blue-50 text-xl font-extrabold tracking-tight text-blue-600">
              RC
            </div>
          </div>
          <h1 className="text-xl font-bold text-slate-900">Preparing Your Exam...</h1>
          <p className="mx-auto mt-3 inline-flex max-w-full flex-wrap justify-center rounded-full bg-blue-50 px-3 py-1 text-xs font-medium text-slate-700">
            {examination || "Exam"} • {subjects.map(getSubjectName).join(", ") || "Subject"} • {yearParam} • {requestedCount} Questions
          </p>

          <ol className="mt-7 space-y-4 text-left">
            {preparationItems.map((item, index) => {
              const isCompleted = preparationStep > index;
              const isInProgress = preparationStep === index;
              return (
                <li key={item} className="flex items-start gap-3 text-sm text-slate-700">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center">
                    {isCompleted ? (
                      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500 text-white">
                        <Check className="h-3 w-3" strokeWidth={3} />
                      </span>
                    ) : isInProgress ? (
                      <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
                    ) : (
                      <span className="h-2 w-2 rounded-full bg-slate-200" />
                    )}
                  </span>
                  <span>{item}</span>
                </li>
              );
            })}
          </ol>

          <div className="mt-7">
            <div
              className="h-2 overflow-hidden rounded-full bg-slate-100"
              role="progressbar"
              aria-label="Exam preparation progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={preparationProgress}
            >
              <div
                className="h-full rounded-full bg-blue-600 transition-[width] duration-300 ease-out"
                style={{ width: `${preparationProgress}%` }}
              />
            </div>
            <p className="mt-2 text-right text-sm font-bold text-blue-600">{preparationProgress}%</p>
          </div>

          <p className="mt-5 text-xs text-slate-400">
            Tip: Use keys A–D to answer faster and N/P to move between questions.
          </p>
        </section>
      </StudyRoomScene>
    );
  }

  if (trialBlocked) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center px-4">
        <SubscriptionModal open={showSubscription} onOpenChange={setShowSubscription} />
      </div>
    );
  }

  if (questions.length === 0) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center px-4">
        <Card className="max-w-sm w-full">
          <CardContent className="p-6 text-center">
            <BookOpen className="h-8 w-8 mx-auto mb-3 text-muted-foreground" />
            <p className="text-sm font-medium">No questions available</p>
            <p className="text-xs text-muted-foreground mt-1">Questions haven't been added for this subject yet.</p>
            <Button className="mt-4 h-8 text-xs" onClick={() => navigate("/dashboard")}>Back to Dashboard</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <>
      {submitting && <ExamSubmitOverlay isComplete={submissionComplete} />}
    <div className="exam-page min-h-[100dvh] overflow-x-clip bg-background flex flex-col">
      {/* Header */}
      <header data-tour="exam-tools" className="exam-mobile-header border-b border-border bg-card/80 backdrop-blur-sm sticky top-0 z-20 lg:hidden">
        <div className="max-w-4xl mx-auto w-full px-3 sm:px-4 py-1.5 flex items-center justify-between gap-2 safe-area-top">
          <div className="flex min-w-0 items-center gap-1.5">
            <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0" onClick={() => navigate("/dashboard")} aria-label="Back to dashboard">
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <div className="min-w-0 overflow-hidden">
              <Logo size="sm" showText />
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <div data-tour="exam-calculator" className="shrink-0">
              <ScientificCalculator mobile />
              <Button
                type="button"
                variant={readAloudEnabled ? "default" : "outline"}
                size="icon"
                className="h-11 w-11 rounded-xl shrink-0"
                onClick={toggleReadAloud}
                aria-label={readAloudEnabled ? "Turn read aloud off" : "Read question aloud"}
                aria-pressed={readAloudEnabled}
                disabled={!currentQuestion || submitting}
                title={readAloudEnabled ? "Turn read aloud off" : "Read question aloud"}
              >
                {readAloudEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              </Button>
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="outline" size="icon" className="h-11 w-11 rounded-xl" aria-label="More exam actions">
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" sideOffset={6}>
                {!isTimed && (
                  <DropdownMenuItem onSelect={shuffleQuestionSet}>
                    <Shuffle className="mr-2 h-4 w-4" /> Shuffle questions
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onSelect={handleShare}>
                  <Share2 className="mr-2 h-4 w-4" /> Share exam
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        <div className="max-w-4xl mx-auto w-full px-3 sm:px-4 pb-2">
          <div className="flex items-center justify-between gap-2">
            <span className="flex min-w-0 items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
              <BookOpen className="h-3.5 w-3.5 shrink-0 text-primary" />
              <span className="truncate capitalize">{mode} · {examination}{selectedYear ? ` ${selectedYear}` : " · All years"}</span>
            </span>
            <div className="flex min-w-0 shrink-0 items-center gap-1.5">
              {isTimed && (
                <span role="timer" aria-live={timeLeft <= 60 ? "assertive" : "off"} className={cn("flex h-11 items-center gap-1 rounded-xl bg-secondary px-2.5 font-mono text-[11px] font-bold", timeLeft <= 60 && "text-destructive")}>
                  <Clock className="h-3.5 w-3.5" />{formatTime(timeLeft)}
                </span>
              )}
              <button
                type="button"
                data-tour="exam-question-picker"
                aria-expanded={showNav}
                aria-controls="exam-mobile-nav"
                aria-label={`Open question navigator. Question ${currentIndex + 1} of ${totalQuestions}`}
                className="flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-xl bg-secondary px-2.5 text-xs font-semibold"
                onClick={() => setShowNav(!showNav)}
              >
                <ListOrdered className="h-3.5 w-3.5 shrink-0 text-primary" />
                <span>Questions</span>
                <span className="tabular-nums">{currentIndex + 1}/{totalQuestions}</span>
                <ChevronDown className="h-3.5 w-3.5 shrink-0" />
              </button>
            </div>
          </div>
          <div className="mt-1 flex items-center justify-between text-[10px] text-muted-foreground">
            <span>{answeredCount} answered</span>
            <span>{Math.max(0, totalQuestions - answeredCount)} remaining</span>
          </div>
          <Progress value={((currentIndex + 1) / totalQuestions) * 100} className="mt-1 h-1" />
        </div>

        {/* Subject Tabs */}
        {hasMultipleSubjects && (
          <div className="max-w-4xl mx-auto px-4 py-2">
            <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide">
              {subjects.map(subj => {
                const SubjIcon = SUBJECTS.find(s => s.id === subj)?.icon || BookOpen;
                return (
                  <button
                    key={subj}
                    onClick={() => switchSubject(subj)}
                    className={cn(
                      "flex min-h-11 items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold whitespace-nowrap transition-all",
                      activeSubject === subj
                        ? "bg-primary text-primary-foreground shadow-md"
                        : "bg-secondary text-secondary-foreground hover:bg-secondary/80"
                    )}
                  >
                    <SubjIcon className="h-3.5 w-3.5" />
                    {getSubjectName(subj)}
                    <span className="text-[10px] opacity-80">{(questionsBySubject[subj] || []).filter((question) => Boolean(answers[question.id])).length}/{(questionsBySubject[subj] || []).length}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

      </header>

      <header className="exam-desktop-header sticky top-0 z-30 hidden border-b border-slate-200 bg-white/95 shadow-sm backdrop-blur-xl lg:block">
        <div className="mx-auto flex max-w-[1440px] items-center gap-3 px-5 py-3">
          <div className="flex shrink-0 items-center gap-2">
            <Button variant="ghost" size="icon" className="h-9 w-9 rounded-xl" onClick={() => navigate("/dashboard")} aria-label="Back to dashboard">
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <Logo size="sm" showText />
          </div>
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span className="max-w-[300px] truncate rounded-full bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800">
              {subjects.map(getSubjectName).join(" · ") || "All subjects"}{examination ? ` · ${examination}` : ""}{selectedYear ? ` ${selectedYear}` : ""}
            </span>
            <span className="shrink-0 rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold capitalize text-slate-700">{mode} Mode</span>
            {!isTimed && (
              <Button variant="outline" size="sm" className="h-9 shrink-0 rounded-xl gap-1.5" onClick={shuffleQuestionSet} title="Shuffle question order">
                <Shuffle className="h-3.5 w-3.5" /><span className="text-xs">Shuffle</span>
              </Button>
            )}
            <Button variant="outline" size="icon" className="h-9 w-9 shrink-0 rounded-xl" onClick={handleShare} title="Share exam" aria-label="Share exam">
              <Share2 className="h-4 w-4" />
            </Button>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <ScientificCalculator />
            <Button
              type="button"
              variant={readAloudEnabled ? "default" : "outline"}
              size="icon"
              className="h-9 w-9 rounded-xl shrink-0"
              onClick={toggleReadAloud}
              aria-label={readAloudEnabled ? "Turn read aloud off" : "Read question aloud"}
              aria-pressed={readAloudEnabled}
              disabled={!currentQuestion || submitting}
              title={readAloudEnabled ? "Turn read aloud off" : "Read question aloud"}
            >
              {readAloudEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </Button>
            {isTimed && (
              <span className={cn("flex h-9 items-center gap-1.5 rounded-xl border px-3 font-mono text-sm font-bold tabular-nums", timeLeft < 300 ? "border-red-200 bg-red-50 text-red-600" : "border-slate-200 bg-slate-50 text-slate-700")} aria-live="polite">
                <Clock className="h-4 w-4" />{formatTime(timeLeft)}
              </span>
            )}
            <Button className="h-9 rounded-xl bg-red-600 px-4 text-sm font-semibold text-white hover:bg-red-700" onClick={confirmAndSubmit} disabled={submitting}>
              <Send className="mr-2 h-4 w-4" /> Submit Exam
            </Button>
          </div>
        </div>
        {hasMultipleSubjects && (
          <div className="mx-auto flex max-w-[1440px] gap-2 overflow-x-auto px-5 pb-2 scrollbar-hide">
            {subjects.map((subj) => {
              const SubjIcon = SUBJECTS.find((subject) => subject.id === subj)?.icon || BookOpen;
              return (
                <button
                  key={subj}
                  type="button"
                  onClick={() => switchSubject(subj)}
                  className={cn("flex min-h-10 shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors", activeSubject === subj ? "bg-primary text-primary-foreground" : "bg-slate-100 text-slate-600 hover:bg-slate-200")}
                >
                  <SubjIcon className="h-3.5 w-3.5" />{getSubjectName(subj)}
                    <span className="text-[10px] opacity-80">{(questionsBySubject[subj] || []).filter((question) => Boolean(answers[question.id])).length}/{(questionsBySubject[subj] || []).length}</span>
                </button>
              );
            })}
          </div>
        )}
        <div className="mx-auto max-w-[1440px] px-5 pb-2">
          <div className="mb-1.5 flex items-center justify-between text-[11px] text-slate-500">
            <span>{answeredCount} of {totalQuestions} answered</span>
            <span>Question {currentIndex + 1} of {totalQuestions}</span>
          </div>
          <Progress value={totalQuestions ? (answeredCount / totalQuestions) * 100 : 0} className="h-1.5" />
        </div>
      </header>

      {/* Question Nav Grid */}
      <AnimatePresence>
        {showNav && (
          <motion.div id="exam-mobile-nav" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="exam-mobile-nav overflow-hidden border-b border-border bg-card lg:hidden">
            <div data-tour="exam-question-grid" className="max-h-[35dvh] max-w-4xl mx-auto w-full overflow-y-auto px-3 py-3 sm:px-4">
              <div className="flex flex-wrap gap-1.5">
                {navigatorQuestions.map((q, idx) => (
                  <button key={q.id} onClick={() => goToQuestion(idx)} className={cn("h-9 w-9 rounded-xl text-[11px] font-semibold transition-colors", idx === currentIndex && "ring-2 ring-primary", answers[q.id] ? "bg-primary text-primary-foreground" : flagged.has(q.id) ? "bg-warning text-warning-foreground" : "bg-secondary text-secondary-foreground")}>
                    {idx + 1}
                  </button>
                ))}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Content */}
      <div className="exam-workspace flex-1">
        <main className="exam-question-main w-full px-3 py-4 sm:px-4 sm:py-6">
          {currentQuestion && (
            <AnimatePresence mode="wait">
              <motion.div ref={questionCardRef} data-tour="exam-question" className={cn("exam-question-card scroll-mt-24", currentQuestion.passage && "has-comprehension")} key={`${activeSubject}-${currentIndex}`} initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} transition={{ duration: 0.2 }} onAnimationComplete={() => questionCardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}>
              {currentQuestion.passage && (
                <Card className="exam-comprehension-panel mb-3 border-border/50">
                  <CardContent className="p-4 sm:p-5 max-h-[55vh] sm:max-h-[60vh] lg:max-h-[calc(100dvh-15rem)] overflow-y-auto overscroll-contain">
                    <div className="mb-3 flex items-center justify-between gap-3">
                      <p className="text-xs uppercase tracking-wider text-muted-foreground font-semibold">📖 Comprehension Passage</p>
                      <div className="flex shrink-0 items-center gap-1" aria-label="Passage text size controls">
                        <button type="button" onClick={() => setPassageFontSize((size) => Math.max(14, size - 1))} disabled={passageFontSize <= 14} aria-label="Decrease passage text size" className="h-8 min-w-8 rounded-lg border border-border px-2 text-xs font-semibold disabled:opacity-40">A−</button>
                        <button type="button" onClick={() => setPassageFontSize((size) => Math.min(22, size + 1))} disabled={passageFontSize >= 22} aria-label="Increase passage text size" className="h-8 min-w-8 rounded-lg border border-border px-2 text-xs font-semibold disabled:opacity-40">A+</button>
                      </div>
                    </div>
                    <p className="leading-7 whitespace-pre-wrap" style={{ fontSize: `${passageFontSize}px` }}>{currentQuestion.passage}</p>
                  </CardContent>
                </Card>
              )}
              {currentQuestion.diagram_url && (
                <figure className="mb-4 overflow-hidden rounded-2xl border border-border/60 bg-card p-2 sm:p-3">
                  <img
                    src={currentQuestion.diagram_url}
                    alt={`Diagram for ${currentQuestion.topic || "this question"}`}
                    className="mx-auto max-h-[50vh] w-full object-contain"
                    loading="lazy"
                    decoding="async"
                  />
                </figure>
              )}
              <div className="mb-5 rounded-2xl border border-border/60 bg-card p-4 sm:mb-4 sm:border-0 sm:bg-transparent sm:p-0">
                <div className="flex items-start justify-between gap-2 mb-1">
                  <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-[13px] font-medium leading-5 text-foreground/70">Q{currentIndex + 1} · {currentQuestion.topic} · {currentQuestion.difficulty}</span>
                  </div>
                  <button type="button" aria-label={flagged.has(currentQuestion.id) ? "Remove question flag" : "Flag question for review"} onClick={toggleFlag} className="shrink-0 rounded-lg p-2 hover:bg-secondary">
                    <Flag className={cn("h-3.5 w-3.5", flagged.has(currentQuestion.id) ? "text-warning fill-warning" : "text-muted-foreground")} />
                  </button>
                </div>
                <p className="text-[15px] sm:text-base font-semibold leading-7">{currentQuestion.question_text}</p>
              </div>
              <div className="exam-answer-list space-y-2">
                {currentQuestion.options.map((option) => {
                  const isSelected = answers[currentQuestion.id] === option.label;
                  const isCorrect = option.label.toUpperCase() === currentCorrectAnswer;
                  const showFeedback = isPractice && showResult && Boolean(correctOption);
                  return (
                    <div key={option.label}>
                      <motion.button aria-pressed={isSelected} whileTap={{ scale: 0.99 }} onClick={() => selectAnswer(currentQuestion.id, option.label)}
                        className={cn("exam-answer-option w-full min-h-[58px] text-left p-3.5 sm:p-4 rounded-2xl border-2 transition-all text-base leading-relaxed flex items-center gap-3 active:scale-[0.995]",
                          showFeedback && isCorrect ? "border-[hsl(var(--success))] bg-[hsl(var(--success))]/10" : showFeedback && isSelected && !isCorrect ? "border-destructive bg-destructive/10" : isSelected ? "border-primary bg-primary/5" : "border-border/50 hover:border-primary/30")}>
                        <span className={cn("shrink-0 h-8 w-8 rounded-full flex items-center justify-center text-xs font-bold", isSelected ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground")}>{option.label}</span>
                        <span className="flex-1">{option.text}</span>
                        {isSelected && !showFeedback && (
                          <X className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                        )}
                        {showFeedback && isCorrect && <CheckCircle2 className="h-4 w-4 text-[hsl(var(--success))] shrink-0" />}
                        {showFeedback && isSelected && !isCorrect && <XCircle className="h-4 w-4 text-destructive shrink-0" />}
                      </motion.button>
                      {showFeedback && isSelected && (
                        <motion.p ref={feedbackRef} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} className={cn("text-xs mt-1 ml-9 leading-relaxed scroll-mt-24", isCorrect ? "text-[hsl(var(--success))]" : "text-muted-foreground")}>
                          {isCorrect
                            ? `✅ Correct! ${currentQuestion.exam_hint || "Well done!"}`
                            : `❌ Not quite. ${currentQuestion.exam_hint || "Review this concept."}`}
                        </motion.p>
                      )}
                    </div>
                  );
                })}
              </div>
              {isPractice && showResult && correctOption && (
                <motion.div ref={explanationRef} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="mt-3 p-3 bg-secondary/50 rounded-lg scroll-mt-24">
                  <p className="mb-1 text-sm font-semibold">Correct answer: {correctOption.label}) {correctOption.text}</p>
                  <p className="text-xs uppercase tracking-wider text-muted-foreground font-semibold mb-1">Explanation</p>
                  {fullExplanation ? (
                    <div className={cn(
                      "prose prose-sm max-w-none dark:prose-invert",
                      "[&>*:first-child]:mt-0 [&>*:last-child]:mb-0",
                      "[&_ol]:my-2 [&_ul]:my-2 [&_li]:my-1",
                      isExplanationExpanded && "max-h-[55vh] overflow-y-auto overscroll-contain pr-2",
                    )}>
                      <ReactMarkdown>
                        {isExplanationExpanded ? fullExplanation : conciseExplanation}
                      </ReactMarkdown>
                    </div>
                  ) : (
                    <p className="text-sm leading-relaxed">An explanation is not available for this question yet.</p>
                  )}
                  {fullExplanation && fullExplanation !== conciseExplanation && (
                    <button
                      type="button"
                      aria-expanded={isExplanationExpanded}
                      onClick={() => setExpandedExplanationId(isExplanationExpanded ? null : currentQuestion.id)}
                      className="mt-2 text-sm font-semibold text-primary hover:underline"
                    >
                      {isExplanationExpanded ? "Show less" : "Show full explanation"}
                    </button>
                  )}
                </motion.div>
              )}
              {isPractice && showResult && correctOption && (
                <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }} className="mt-2">
                  <p className="text-xs font-medium text-primary">{getMotivationalMessage()}</p>
                  {shouldShowTip() && (
                    <p className="text-xs text-muted-foreground mt-1 italic">{getLearningTip()}</p>
                  )}
                </motion.div>
              )}
            </motion.div>
          </AnimatePresence>
          )}
        </main>
        <aside className="exam-desktop-navigator" aria-label="Question navigator">
          <Card className="overflow-hidden rounded-2xl border-slate-200 bg-white shadow-sm">
            <CardContent className="p-4">
              <div className="mb-3 flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Question Navigator</h2>
                  <p className="mt-1 text-[11px] text-slate-500">Jump to any question</p>
                </div>
                <span className="shrink-0 rounded-full bg-blue-50 px-2.5 py-1 text-[10px] font-semibold text-blue-800">{answeredCount}/{totalQuestions} Answered</span>
              </div>
              <Progress value={totalQuestions ? (answeredCount / totalQuestions) * 100 : 0} className="mb-4 h-1.5" />
              <div className="exam-question-grid">
                {navigatorQuestions.map((question, index) => {
                  const isCurrent = index === currentIndex;
                  const isFlagged = flagged.has(question.id);
                  const isAnswered = Boolean(answers[question.id]);
                  return (
                    <button
                      type="button"
                      key={question.id}
                      aria-current={isCurrent ? "step" : undefined}
                      aria-label={`Question ${index + 1}${isCurrent ? ", current" : ""}${isAnswered ? ", answered" : ", unanswered"}${isFlagged ? ", flagged for review" : ""}`}
                      onClick={() => goToQuestion(index)}
                      className={cn("exam-question-number", isCurrent ? "is-current" : isFlagged ? "is-flagged" : isAnswered ? "is-answered" : "is-unanswered")}
                    >
                      {index + 1}
                      {isFlagged && <Flag className="absolute right-1 top-1 h-2.5 w-2.5 fill-current" aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
              <div className="mt-4 grid grid-cols-2 gap-x-3 gap-y-2 text-[11px] text-slate-600">
                <span className="flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-full bg-blue-600" />Current</span>
                <span className="flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-full bg-emerald-500" />Answered</span>
                <span className="flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-full bg-amber-500" />Flagged</span>
                <span className="flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-full bg-slate-300" />Unanswered</span>
              </div>
            </CardContent>
            <div className="border-t border-slate-100 bg-slate-50 px-3 py-2 text-center text-[10px] text-slate-500">
              A–D to answer <span className="mx-1 text-slate-300">·</span> ← → to navigate
            </div>
          </Card>
        </aside>
      </div>

      <div className="exam-desktop-controls">
        <div className="exam-desktop-controls-inner">
          <div className="exam-desktop-controls-actions">
            <Button variant="outline" className="h-10 rounded-xl" disabled={isFirstExamQuestion} onClick={() => moveQuestion(-1)}>
              <ArrowLeft className="mr-2 h-4 w-4" /> Previous
            </Button>
            <Button variant="outline" className={cn("h-10 rounded-xl", flagged.has(currentQuestion.id) && "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100")} onClick={toggleFlag}>
              <Flag className={cn("mr-2 h-4 w-4", flagged.has(currentQuestion.id) && "fill-current")} />{flagged.has(currentQuestion.id) ? "Flagged" : "Flag for Review"}
            </Button>
            <span className="flex-1" />
            {isLastExamQuestion ? (
              <Button className="h-10 rounded-xl bg-primary px-5" onClick={confirmAndSubmit} disabled={submitting}>
                Submit Exam <Send className="ml-2 h-4 w-4" />
              </Button>
            ) : (
              <Button className="h-10 rounded-xl px-5" onClick={() => moveQuestion(1)}>
                {currentIndex === totalQuestions - 1 ? "Next Subject" : "Next Question"} <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            )}
          </div>
          <div aria-hidden="true" />
        </div>
      </div>

      {/* Footer */}
      <footer data-tour="exam-bottom-nav" className="exam-mobile-footer border-t border-border bg-card/95 backdrop-blur-xl sticky bottom-0 z-20 safe-area-bottom shadow-[0_-8px_24px_rgba(15,23,42,0.06)] lg:hidden">
        <div className="max-w-4xl mx-auto w-full px-3 sm:px-4 py-3 flex items-center justify-between gap-3">
          <Button variant="ghost" size="sm" className="h-11 min-w-20 rounded-xl text-sm" disabled={isFirstExamQuestion} onClick={() => moveQuestion(-1)}>
            <ArrowLeft className="h-4 w-4 mr-1" /> Prev
          </Button>
          {isLastExamQuestion ? (
            <Button size="sm" className="h-11 min-w-28 rounded-xl text-xs" onClick={confirmAndSubmit} disabled={submitting}>
              {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5 mr-1" />} Submit
            </Button>
          ) : (
            <Button size="sm" className="h-11 min-w-20 rounded-xl text-sm" onClick={() => moveQuestion(1)}>
              {currentIndex === totalQuestions - 1 ? "Next Subject" : "Next"} <ArrowRight className="h-4 w-4 ml-1" />
            </Button>
          )}
        </div>
      </footer>
    </div>
      <OnboardingTour
        active={cbtTour.active && Boolean(currentQuestion)}
        onDismiss={() => { setShowNav(false); cbtTour.dismiss(); }}
        onStepChange={handleCBTTourStepChange}
        steps={CBT_TOUR_STEPS}
      />
      {/* Submit Confirmation Dialog */}
      {showConfirmSubmit && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="bg-card rounded-2xl p-6 max-w-sm w-full shadow-2xl border border-border">
            <div className="text-center space-y-3">
              <div className="h-12 w-12 rounded-full bg-primary/10 flex items-center justify-center mx-auto">
                <Send className="h-5 w-5 text-primary" />
              </div>
              <h3 className="text-base font-bold">Submit Exam?</h3>
              <p className="text-xs text-muted-foreground">
                {profileName || "Student"}, are you sure you want to submit? You've answered {Object.keys(answers).length} of {questions.length} questions across all selected subjects.
              </p>
              <div className="flex gap-3 pt-2">
                <Button variant="outline" className="flex-1 h-10 text-sm rounded-xl" onClick={() => setShowConfirmSubmit(false)}>
                  No, Go Back
                </Button>
                <Button className="flex-1 h-10 text-sm rounded-xl" onClick={handleSubmit}>
                  Yes, Submit
                </Button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </>
  );
};

export default Exam;
