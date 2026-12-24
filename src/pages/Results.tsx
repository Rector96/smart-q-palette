import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import {
  ArrowUpRight,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Clock,
  RotateCcw,
  Target,
  XCircle,
  Zap,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import ReactMarkdown from "react-markdown";
import { cleanQuestionExplanation, summarizeQuestionExplanation } from "@/lib/questionExplanation";
import type { Database } from "@/integrations/supabase/types";
import CBTResultSharePanel from "@/components/CBTResultSharePanel";
import ExamSubmitOverlay from "@/components/ExamSubmitOverlay";
import "./QuizRoom.css";
import "./Results.css";

type ExamSession = Database["public"]["Tables"]["exam_sessions"]["Row"];
type QuestionRow = Database["public"]["Tables"]["questions"]["Row"];
type ResultQuestion = Pick<
  QuestionRow,
  | "id"
  | "subject"
  | "topic"
  | "question_text"
  | "option_a"
  | "option_b"
  | "option_c"
  | "option_d"
  | "option_e"
  | "correct_answer"
  | "explanation"
  | "diagram_file"
  | "diagram_url"
  | "passage"
>;
type HistoryRow = Pick<
  Database["public"]["Tables"]["user_history"]["Row"],
  "id" | "question_id" | "selected_answer" | "is_correct" | "session_id"
> & {
  questions: ResultQuestion | null;
};
type AnswerFilter = "all" | "wrong" | "correct";

const getSessionShareSubject = (
  session: Pick<ExamSession, "subjects" | "examination" | "exam_year">,
) => {
  const exam = [session.examination, session.exam_year ? String(session.exam_year) : null]
    .filter(Boolean)
    .join(" · ");
  const subjects = (session.subjects || []).join(" · ");
  return [exam, subjects].filter(Boolean).join(" — ") || "Practice";
};

const Results = () => {
  const { toast } = useToast();
  const { sessionId } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [session, setSession] = useState<ExamSession | null>(null);
  const [profileName, setProfileName] = useState("");
  const [referralCode, setReferralCode] = useState("");
  const [topicBreakdown, setTopicBreakdown] = useState<Record<string, { correct: number; total: number }>>({});
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [historyLoadError, setHistoryLoadError] = useState("");
  const [answerFilter, setAnswerFilter] = useState<AnswerFilter>("all");
  const [expandedExplanationIds, setExpandedExplanationIds] = useState<Set<string>>(new Set());
  const [resultsPassageFontSize, setResultsPassageFontSize] = useState(16);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [isSdashApiResult, setIsSdashApiResult] = useState(false);
  const [sessionStatus, setSessionStatus] = useState("");

  useEffect(() => {
    setSession(null);
    setIsSdashApiResult(false);
    setSessionStatus("");
    setResultsPassageFontSize(16);
    setHistory([]);
    setHistoryLoadError("");
    setExpandedExplanationIds(new Set());
    setTopicBreakdown({});
    setProfileName("");
    setReferralCode("");
    if (!user || !sessionId) {
      setLoading(false);
      setLoadError("This result could not be found.");
      return;
    }

    let active = true;
    setLoading(true);
    setLoadError("");
    setAnswerFilter("all");

    const fetchResults = async () => {
      try {
        const [
          { data: sessionData, error: sessionError },
          { data: profile, error: profileError },
          { data: referralProfile, error: referralError },
        ] = await Promise.all([
          supabase.from("exam_sessions").select("id,user_id,mode,subjects,total_questions,correct_answers,score_percentage,duration_seconds,allowed_duration_seconds,subject_question_counts,completed,started_at,completed_at,examination,exam_year").eq("id", sessionId).eq("user_id", user.id).single(),
          supabase.from("profiles").select("full_name").eq("user_id", user.id).maybeSingle(),
          supabase.from("referral_profiles").select("referral_code").eq("user_id", user.id).maybeSingle(),
        ]);

        if (!active) return;
        if (sessionError?.code === "PGRST116") {
          // SdashAPI sessions live in their own protected tables. Fall back only
          // when the local session row is absent, not for network or permission errors.
          const { data: providerData, error: providerError } = await supabase.functions.invoke(
            "sdashapi-result",
            { body: { sessionId } },
          );
          if (!active) return;
          const providerResult = providerData?.result ?? providerData;
          if (providerError || !providerResult?.ok || !Array.isArray(providerResult.questions)) {
            const message = providerData?.message || providerError?.message || sessionError.message;
            setLoadError(message);
            toast({ title: "Could not load quiz results", description: message, variant: "destructive" });
            return;
          }

          setIsSdashApiResult(true);
          setSessionStatus(String(providerResult.status || ""));
          const normalizedSession = {
            id: providerResult.session_id,
            user_id: user.id,
            mode: providerResult.exam_mode,
            subjects: providerResult.subjects || [providerResult.subject].filter(Boolean),
            total_questions: providerResult.total_questions,
            correct_answers: providerResult.correct_count,
            score_percentage: providerResult.score,
            duration_seconds: providerResult.time_used_seconds ?? 0,
            allowed_duration_seconds: providerResult.allowed_duration_seconds ?? providerResult.duration_seconds ?? 0,
            subject_question_counts: providerResult.subject_question_counts || {},
            completed: true,
            started_at: providerResult.started_at,
            completed_at: providerResult.submitted_at,
            examination: providerResult.examination,
            exam_year: providerResult.exam_year,
          } as ExamSession;
          setSession(normalizedSession);
          if (profile?.full_name) setProfileName(profile.full_name);
          if (referralProfile?.referral_code) setReferralCode(referralProfile.referral_code);

          const providerHistory: HistoryRow[] = providerResult.questions.map((question: {
            position: number; subject: string; topic?: string | null; question: string; passage?: string | null; options: Record<string, string>;
            image?: string | null; selected_answer?: string | null; correct_answer: string;
            is_correct?: boolean | null; solution?: string | null;
          }) => {
            const options = question.options || {};
            const selectedAnswer = question.selected_answer || "X";
            const resultQuestion = {
              id: `${sessionId}-${question.position}`,
              subject: question.subject,
              topic: question.topic?.trim() || "Unknown",
              question_text: question.question,
              passage: question.passage || null,
              option_a: options.A || null,
              option_b: options.B || null,
              option_c: options.C || null,
              option_d: options.D || null,
              option_e: options.E || null,
              correct_answer: question.correct_answer,
              explanation: question.solution || null,
              diagram_file: null,
              diagram_url: question.image || null,
            } as unknown as ResultQuestion;
            return {
              id: `${sessionId}-${question.position}`,
              question_id: resultQuestion.id,
              selected_answer: selectedAnswer,
              is_correct: Boolean(question.is_correct),
              session_id: sessionId!,
              questions: resultQuestion,
            } as HistoryRow;
          });
          setHistory(providerHistory);
          const providerBreakdown: Record<string, { correct: number; total: number }> = {};
          providerHistory.forEach((answer) => {
            const topic = answer.questions?.topic || "Unknown";
            if (!providerBreakdown[topic]) providerBreakdown[topic] = { correct: 0, total: 0 };
            providerBreakdown[topic].total += 1;
            if (answer.is_correct) providerBreakdown[topic].correct += 1;
          });
          setTopicBreakdown(providerBreakdown);
          setHistoryLoadError("");
          return;
        }

        setSession(sessionData);
        if (profileError) console.error("Could not load profile name for result:", profileError.message);
        if (profile?.full_name) setProfileName(profile.full_name);
        if (referralError) console.error("Could not load referral code for result:", referralError.message);
        if (referralProfile?.referral_code) setReferralCode(referralProfile.referral_code);

        // Fetch answer rows separately so question embedding cannot hide a saved result.
        const { data: answerRows, error: answersError } = await supabase.from("user_history")
          .select("id,question_id,selected_answer,is_correct,session_id,answered_at")
          .eq("session_id", sessionId)
          .eq("user_id", user.id)
          .order("answered_at", { ascending: true });

        if (!active) return;
        if (answersError) {
          setHistoryLoadError("Your score is saved, but the answer review could not be loaded. Please refresh or contact support.");
          console.error("Could not load CBT answer rows:", answersError.message);
          return;
        }

        const questionIds = [...new Set((answerRows || []).map((answer) => answer.question_id))];
        let questionsById = new Map<string, ResultQuestion>();
        if (questionIds.length > 0) {
          const { data: questionRows, error: questionsError } = await supabase.from("questions")
            .select("id,subject,topic,question_text,option_a,option_b,option_c,option_d,option_e,correct_answer,explanation,diagram_file,diagram_url,passage")
            .in("id", questionIds);
          if (!active) return;
          if (questionsError) {
            setHistoryLoadError("Your score is available, but some question details could not be loaded. Please refresh or contact support.");
            console.error("Could not load CBT question details:", questionsError.message);
          } else {
            questionsById = new Map((questionRows || []).map((question) => [question.id, question]));
          }
        }

        const resultHistory: HistoryRow[] = (answerRows || []).map((answer) => ({
          ...answer,
          questions: questionsById.get(answer.question_id) || null,
        }));
        setHistory(resultHistory);

        const breakdown: Record<string, { correct: number; total: number }> = {};
        resultHistory.forEach((answer) => {
          const topic = answer.questions?.topic || "Unknown";
          if (!breakdown[topic]) breakdown[topic] = { correct: 0, total: 0 };
          breakdown[topic].total += 1;
          if (answer.is_correct) breakdown[topic].correct += 1;
        });
        setTopicBreakdown(breakdown);
        if (resultHistory.length !== Number(sessionData.total_questions)) {
          setHistoryLoadError((current) => current || "Your score is saved, but the answer review is incomplete. Please refresh or contact support.");
        }
      } catch (error) {
        if (!active) return;
        const message = error instanceof Error ? error.message : "Please try again.";
        setLoadError(message);
        toast({ title: "Could not load quiz results", description: message, variant: "destructive" });
      } finally {
        if (active) setLoading(false);
      }
    };

    void fetchResults();
    return () => {
      active = false;
    };
  }, [sessionId, toast, user]);

  const correctCount = history.filter((answer) => answer.is_correct).length;
  const wrongCount = history.length - correctCount;
  const filteredHistory = useMemo(
    () => history
      .map((answer, index) => ({ answer, index }))
      .filter(({ answer }) => answerFilter === "all" ||
        (answerFilter === "correct" ? answer.is_correct : !answer.is_correct)),
    [answerFilter, history],
  );
  const weakestTopic = Object.entries(topicBreakdown)
    .filter(([topic, result]) => topic !== "Unknown" && result.total > 0 && result.correct / result.total <= 0.5)
    .map(([topic, result]) => ({
      topic,
      accuracy: Math.round((result.correct / result.total) * 100),
    }))
    .sort((a, b) => a.accuracy - b.accuracy)[0] || null;

  if (loading) {
    return <ExamSubmitOverlay isComplete />;
  }
  if (!session) {
    return <div className="cbt-results-state" role="alert">{loadError || "This result could not be found."}</div>;
  }

  const totalQuestions = Number(session.total_questions) || 0;
  const correctAnswers = Number(session.correct_answers) || 0;
  const unansweredAnswers = history.filter((answer) => answer.selected_answer?.toUpperCase() === "X").length;
  const wrongAnswers = history.length === totalQuestions
    ? history.filter((answer) => !answer.is_correct && answer.selected_answer?.toUpperCase() !== "X").length
    : Math.max(0, totalQuestions - correctAnswers);
  const durationSeconds = Math.max(0, Math.floor(Number(session.duration_seconds) || 0));
  const durationMinutes = Math.floor(durationSeconds / 60);
  const durationRemainder = durationSeconds % 60;
  const durationLabel = durationMinutes > 0
    ? `${durationMinutes} min${durationRemainder ? ` ${durationRemainder}s` : ""}`
    : `${durationRemainder} sec`;
  const allowedDurationMinutes = Math.ceil((Number(session.allowed_duration_seconds) || 3600) / 60);
  const isUntimedPractice = ["practice", "revision"].includes(String(session.mode || "").toLowerCase());
  const subjectBreakdown = history.reduce<Record<string, { correct: number; total: number }>>((result, answer) => {
    const subject = answer.questions?.subject || "Unknown subject";
    if (!result[subject]) result[subject] = { correct: 0, total: 0 };
    result[subject].total += 1;
    if (answer.is_correct) result[subject].correct += 1;
    return result;
  }, {});
  const roundedScore = Math.round(Number(session.score_percentage) || 0);
  const scoreRingCircumference = 2 * Math.PI * 42;
  const scoreEncouragement = roundedScore >= 70
    ? "Excellent work. Keep building on this result!"
    : roundedScore >= 40
      ? "Good effort. A little more practice will help."
      : "Every score is a starting point. Keep practising!";

  return (
    <main className="cbt-results-page">
      <header className="cbt-results-header">
        <Button
          type="button"
          variant="ghost"
          className="cbt-results-back"
          aria-label="Go back"
          onClick={() => {
            if (location.key === "default") {
              navigate("/dashboard");
            } else {
              navigate(-1);
            }
          }}
        >
          <ArrowLeft aria-hidden="true" />
          <span>Back</span>
        </Button>
        <div className="cbt-results-heading">
          <span className="cbt-results-heading-icon"><BookOpen aria-hidden="true" /></span>
          <div className="cbt-results-heading-copy">
            <span className="cbt-results-heading-kicker">Exam result</span>
            <h1>{getSessionShareSubject(session)}</h1>
          </div>
        </div>
        <div className="cbt-results-actions">
          <Button type="button" className="cbt-results-retry" onClick={() => navigate("/select-subjects?mode=practice")}>
            <RotateCcw aria-hidden="true" /> Retry Test
          </Button>
          <Button
            type="button"
            className="cbt-results-share"
            disabled={isSdashApiResult}
            onClick={() => document.getElementById("cbt-result-share")?.scrollIntoView({ behavior: "smooth", block: "center" })}
          >
            Share Result
          </Button>
          <Button type="button" variant="outline" className="cbt-results-dashboard" onClick={() => navigate("/dashboard")}>
            Dashboard
          </Button>
        </div>
      </header>

      <section className="cbt-results-overview" aria-label="CBT result summary">
        <div className="cbt-results-score-summary">
          <div
            className="cbt-results-score-ring"
            role="img"
            aria-label={`You scored ${correctAnswers} out of ${totalQuestions}, ${roundedScore}% accuracy`}
          >
            <svg viewBox="0 0 100 100" aria-hidden="true">
              <circle className="cbt-results-score-accent" cx="50" cy="50" r="47" />
              <circle className="cbt-results-score-track" cx="50" cy="50" r="42" />
              <circle
                className="cbt-results-score-progress"
                cx="50"
                cy="50"
                r="42"
                style={{ strokeDasharray: `${(roundedScore * scoreRingCircumference) / 100} ${scoreRingCircumference}` }}
              />
            </svg>
            <div>
              <span>You scored</span>
              <strong>{correctAnswers}<small>/{totalQuestions}</small></strong>
            </div>
          </div>
          <p className="cbt-results-score-encouragement">{scoreEncouragement}</p>
        </div>

        <div className="cbt-results-overview-details">
          <section className="cbt-results-stats" aria-label="Your exam statistics">
            <div className="cbt-results-stat cbt-results-stat-correct">
              <CheckCircle2 aria-hidden="true" />
              <span className="cbt-results-stat-label">Correct</span>
              <strong>{correctAnswers}/{totalQuestions}</strong>
            </div>
            <div className="cbt-results-stat cbt-results-stat-score">
              <Target aria-hidden="true" />
              <span className="cbt-results-stat-label">Accuracy</span>
              <strong>{roundedScore}%</strong>
            </div>
            <div className="cbt-results-stat cbt-results-stat-time">
              <Clock aria-hidden="true" />
              <span className="cbt-results-stat-label">Time used</span>
              <strong>{durationLabel}</strong>
            </div>
          </section>

          {weakestTopic && (
            <button
              type="button"
              className="cbt-results-weakspot"
              onClick={() => navigate("/select-subjects?mode=practice")}
              aria-label={`Practice ${weakestTopic.topic}, your lowest-scoring topic`}
            >
              <span className="cbt-results-weakspot-icon"><Zap aria-hidden="true" /></span>
              <span className="cbt-results-weakspot-copy">
                <small>Weak spot</small>
                <strong>{weakestTopic.topic} · {weakestTopic.accuracy}%</strong>
              </span>
              <span className="cbt-results-weakspot-action">Practice topic</span>
              <ArrowUpRight aria-hidden="true" className="cbt-results-weakspot-arrow" />
            </button>
          )}

          <p className="cbt-results-overview-note">
            {wrongAnswers} wrong · {unansweredAnswers} unanswered
            {!isUntimedPractice && <> · {allowedDurationMinutes} min allowed</>}
            {sessionStatus.toLowerCase() === "expired" && <> · Time expired — submitted automatically</>}
          </p>
        </div>
      </section>

      <CBTResultSharePanel
        sessionId={session.id}
        userId={user?.id || ""}
        profileName={profileName}
        referralCode={referralCode}
        correct={correctAnswers}
        total={totalQuestions}
        subject={(session.subjects || []).join(", ")}
        examLabel={session.examination || (isUntimedPractice ? "Practice" : String(session.mode || "CBT").toUpperCase())}
        examYear={session.exam_year}
        scorePercentage={roundedScore}
        completedAt={session.completed_at}
        disabled={isSdashApiResult || !session.completed}
      />

      <div className="cbt-results-grid">
        <div className="cbt-results-left-column">
          {Object.keys(subjectBreakdown).length > 1 && (
            <section className="cbt-results-topic-panel" aria-labelledby="cbt-subject-title">
              <div className="cbt-results-panel-heading">
                <h2 id="cbt-subject-title">Subject Breakdown</h2>
              </div>
              <div className="cbt-results-topic-list">
                {Object.entries(subjectBreakdown).map(([subject, stats]) => (
                  <div key={subject} className="cbt-results-topic-row">
                    <span>{subject}</span>
                    <strong>{stats.correct}/{stats.total} correct · {Math.round((stats.correct / Math.max(stats.total, 1)) * 100)}%</strong>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="cbt-results-topic-panel" aria-labelledby="cbt-topic-title">
            <div className="cbt-results-panel-heading">
              <h2 id="cbt-topic-title">Topic Breakdown</h2>
              <div className="cbt-results-topic-legend" aria-label="Topic performance legend">
                <span className="is-weak">Weak Area</span>
                <span className="is-strong">Strong</span>
              </div>
            </div>
            {Object.entries(topicBreakdown).length > 0 ? (
              <div className="cbt-results-topic-list">
                {Object.entries(topicBreakdown).map(([topic, result]) => {
                  const percentage = result.total > 0 ? Math.round((result.correct / result.total) * 100) : 0;
                  const performance = percentage < 50 ? "weak" : percentage >= 70 ? "strong" : "average";
                  return (
                    <div className="cbt-results-topic-row" key={topic}>
                      <div className="cbt-results-topic-title">
                        <span title={topic}>{topic}</span>
                        <strong>{result.correct}/{result.total}</strong>
                      </div>
                      <div
                        className="cbt-results-progress"
                        role="progressbar"
                        aria-label={`${topic} accuracy`}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={percentage}
                      >
                        <span className={`is-${performance}`} style={{ width: `${percentage}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="cbt-results-empty">Topic analysis is not available for this result.</p>
            )}
          </section>
        </div>

        <section className="cbt-results-review-panel" aria-labelledby="cbt-review-title">
          <div className="cbt-results-review-heading">
            <h2 id="cbt-review-title">Question &amp; Answer Review</h2>
            <span>{history.length} questions</span>
          </div>
          <div className="cbt-results-filter-list" role="group" aria-label="Filter answers">
            {([
              ["all", `All (${history.length})`],
              ["wrong", `Wrong (${wrongCount})`],
              ["correct", `Correct (${correctCount})`],
            ] as const).map(([filter, label]) => (
              <button
                type="button"
                aria-pressed={answerFilter === filter}
                className={cn("cbt-results-filter", answerFilter === filter && "is-active")}
                key={filter}
                onClick={() => setAnswerFilter(filter)}
              >
                {label}
              </button>
            ))}
          </div>

          {historyLoadError && <p className="cbt-results-review-warning" role="status">{historyLoadError}</p>}
          {filteredHistory.length > 0 ? (
            <div className="cbt-results-answer-grid">
              {filteredHistory.map(({ answer, index }) => {
                const question = answer.questions;
                const selectedAnswer = answer.selected_answer?.toUpperCase() || "";
                const correctAnswer = question?.correct_answer?.toUpperCase() || "";
                const selectedText = question && selectedAnswer
                  ? question[`option_${selectedAnswer.toLowerCase()}`]
                  : null;
                const correctText = question && correctAnswer
                  ? question[`option_${correctAnswer.toLowerCase()}`]
                  : null;
                const explanation = cleanQuestionExplanation(question?.explanation);
                const conciseExplanation = summarizeQuestionExplanation(explanation);
                const isExplanationExpanded = expandedExplanationIds.has(answer.id);
                const explanationContentId = `cbt-explanation-${answer.id}`;

                return (
                  <article className="cbt-results-answer-card" key={answer.id}>
                    <h3>Question {index + 1}</h3>
                    {question?.passage?.trim() && <section aria-label="English comprehension passage" className="mb-4 max-h-[45vh] overflow-y-auto overscroll-contain rounded-xl border border-primary/15 bg-muted/30 p-4 leading-7 sm:max-h-[50vh]"><div className="mb-2 flex items-center justify-between gap-3"><p className="text-xs font-bold uppercase tracking-wider text-primary">English Comprehension Passage</p><div className="flex shrink-0 items-center gap-1" aria-label="Passage text size controls"><button type="button" onClick={() => setResultsPassageFontSize((size) => Math.max(14, size - 1))} disabled={resultsPassageFontSize <= 14} aria-label="Decrease passage text size" className="h-8 min-w-8 rounded-lg border border-border px-2 text-xs font-semibold disabled:opacity-40">A−</button><button type="button" onClick={() => setResultsPassageFontSize((size) => Math.min(22, size + 1))} disabled={resultsPassageFontSize >= 22} aria-label="Increase passage text size" className="h-8 min-w-8 rounded-lg border border-border px-2 text-xs font-semibold disabled:opacity-40">A+</button></div></div><p className="whitespace-pre-wrap" style={{ fontSize: `${resultsPassageFontSize}px` }}>{question.passage}</p></section>}
                    <p className="cbt-results-question-text">{question?.question_text || "Question text unavailable."}</p>
                    {(question?.diagram_file || question?.diagram_url) && (
                      <img
                        className="cbt-results-question-diagram"
                        src={question.diagram_file || question.diagram_url}
                        alt={`Diagram for question ${index + 1}`}
                        loading="lazy"
                        decoding="async"
                      />
                    )}
                    <div className="cbt-results-answer-choice is-selected">
                      {answer.is_correct ? <CheckCircle2 aria-hidden="true" /> : <XCircle aria-hidden="true" /> }
                      <span>{selectedAnswer && selectedAnswer !== "X" ? `${selectedAnswer}) ${selectedText || "Your answer"}` : "You did not answer this question."}</span>
                      <strong>Your answer</strong>
                    </div>
                    <div className="cbt-results-answer-choice is-correct">
                      <CheckCircle2 aria-hidden="true" />
                      <span>{correctAnswer ? `${correctAnswer}) ${correctText || correctAnswer}` : "Correct answer unavailable."}</span>
                      <strong>Correct answer</strong>
                    </div>
                    <div className="cbt-results-explanation">
                      <h4>Explanation</h4>
                      {explanation ? (
                        <>
                          <div
                            id={explanationContentId}
                            className={cn("cbt-results-explanation-content", isExplanationExpanded && "is-expanded")}
                          >
                            <ReactMarkdown>
                              {isExplanationExpanded ? explanation : conciseExplanation}
                            </ReactMarkdown>
                          </div>
                          {explanation !== conciseExplanation && (
                            <button
                              type="button"
                              aria-expanded={isExplanationExpanded}
                              aria-controls={explanationContentId}
                              className="cbt-results-explanation-toggle"
                              onClick={() => setExpandedExplanationIds((current) => {
                                const next = new Set(current);
                                if (next.has(answer.id)) next.delete(answer.id);
                                else next.add(answer.id);
                                return next;
                              })}
                            >
                              {isExplanationExpanded ? "Show less" : "Show full explanation"}
                            </button>
                          )}
                        </>
                      ) : (
                        <p className="cbt-results-explanation-empty">An explanation is not available for this question yet.</p>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <p className="cbt-results-empty">No questions match this filter.</p>
          )}
        </section>
      </div>

    </main>
  );
};

export default Results;
