import { useMemo, useState } from "react";
import { Search, Users, Target, TrendingUp, AlertCircle, ChevronDown, Download, LoaderCircle } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import type { LiveQuizPdfMetadata } from "@/lib/liveQuizPdf";
import type { LiveQuizHostAnalytics as HostAnalytics } from "../../supabase/functions/_shared/live-quiz-analytics";

interface Props {
  analytics: HostAnalytics;
  report: LiveQuizPdfMetadata;
}

const LiveQuizHostAnalytics = ({ analytics, report }: Props) => {
  const [search, setSearch] = useState("");
  const [downloadingReport, setDownloadingReport] = useState(false);
  const [downloadingParticipantId, setDownloadingParticipantId] = useState<string | null>(null);
  const { toast } = useToast();
  const participantsNeedingSupport = analytics.participants.filter((participant) =>
    participant.topics.some((topic) => topic.answered >= 3 && topic.accuracy < 60)
  ).length;
  const averageAccuracy = analytics.participants.length
    ? Math.round(analytics.participants.reduce((sum, participant) => sum + participant.accuracy, 0) / analytics.participants.length)
    : 0;
  const filteredParticipants = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return query
      ? analytics.participants.filter((participant) => participant.display_name.toLocaleLowerCase().includes(query))
      : analytics.participants;
  }, [analytics.participants, search]);

  const handleDownloadCohort = async () => {
    if (downloadingReport || downloadingParticipantId) return;
    setDownloadingReport(true);
    try {
      const { downloadLiveQuizCohortPdf } = await import("@/lib/liveQuizPdf");
      await downloadLiveQuizCohortPdf(report, analytics);
      toast({ title: "Quiz summary downloaded", description: "Your ROCKCBT cohort PDF is ready." });
    } catch (error) {
      toast({
        title: "Could not create quiz summary",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "destructive",
      });
    } finally {
      setDownloadingReport(false);
    }
  };

  const handleDownloadParticipant = async (participant: HostAnalytics["participants"][number]) => {
    if (downloadingReport || downloadingParticipantId) return;
    setDownloadingParticipantId(participant.user_id);
    try {
      const { downloadLiveQuizParticipantPdf } = await import("@/lib/liveQuizPdf");
      await downloadLiveQuizParticipantPdf(report, participant);
      toast({ title: "Learner report downloaded", description: "The ROCKCBT individual PDF is ready." });
    } catch (error) {
      toast({
        title: "Could not create learner report",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "destructive",
      });
    } finally {
      setDownloadingParticipantId(null);
    }
  };

  return (
    <section aria-labelledby="live-quiz-host-report-title" className="mx-auto mt-5 w-full max-w-5xl overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
      <header className="bg-gradient-to-br from-slate-950 via-blue-950 to-indigo-900 p-5 text-white sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-blue-100">
              <Users className="h-3.5 w-3.5" /> Private host report
            </span>
            <h2 id="live-quiz-host-report-title" className="mt-3 text-xl font-extrabold tracking-tight sm:text-2xl">
              How your students are doing
            </h2>
            <p className="mt-1 max-w-xl text-sm leading-6 text-blue-100/80">
              Individual topic results are visible to you as the host. Students see their own report only.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              className="min-h-10 rounded-xl bg-white text-slate-950 hover:bg-blue-50"
              disabled={downloadingReport || Boolean(downloadingParticipantId)}
              onClick={() => void handleDownloadCohort()}
            >
              {downloadingReport
                ? <LoaderCircle aria-hidden="true" className="mr-2 h-4 w-4 animate-spin" />
                : <Download aria-hidden="true" className="mr-2 h-4 w-4" />}
              {downloadingReport ? "Preparing PDF…" : "Download quiz summary"}
            </Button>
            <div className="min-w-24 rounded-2xl border border-white/10 bg-white/10 p-3">
              <p className="flex items-center gap-1 text-xs font-semibold text-blue-100"><Users className="h-3.5 w-3.5" /> Players</p>
              <p className="mt-1 text-2xl font-black">{analytics.participants.length}</p>
            </div>
            <div className="min-w-24 rounded-2xl border border-white/10 bg-white/10 p-3">
              <p className="flex items-center gap-1 text-xs font-semibold text-blue-100"><Target className="h-3.5 w-3.5" /> Avg. accuracy</p>
              <p className="mt-1 text-2xl font-black">{averageAccuracy}%</p>
            </div>
          </div>
        </div>
      </header>

      <div className="grid gap-5 p-5 sm:p-7 lg:grid-cols-2">
        <section className="min-w-0">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">Topics to revisit as a group</h3>
              <p className="mt-1 text-xs text-slate-500">Based on all question attempts in this room</p>
            </div>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
              <AlertCircle className="h-5 w-5" />
            </span>
          </div>
          {analytics.topics.length ? (
            <ul className="space-y-4">
              {analytics.topics.map((topic) => (
                <li key={topic.topic}>
                  <div className="mb-1.5 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="break-words text-sm font-bold text-slate-800">{topic.topic}</p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {topic.correct}/{topic.total} correct · {topic.participants} {topic.participants === 1 ? "player" : "players"}
                      </p>
                    </div>
                    <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-extrabold ${
                      topic.accuracy < 60 ? "bg-amber-100 text-amber-800" : topic.accuracy >= 75 ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-700"
                    }`}>{topic.accuracy}%</span>
                  </div>
                  <div
                    role="progressbar"
                    aria-label={`${topic.topic} group accuracy`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={topic.accuracy}
                    className="h-2 overflow-hidden rounded-full bg-slate-100"
                  >
                    <div className={`h-full rounded-full ${topic.accuracy < 60 ? "bg-amber-500" : topic.accuracy >= 75 ? "bg-emerald-500" : "bg-blue-500"}`} style={{ width: `${topic.accuracy}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">No topic analytics are available for this room.</p>
          )}
        </section>

        <section className="min-w-0">
          <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">Individual learner reports</h3>
              <p className="mt-1 text-xs text-slate-500">
                {participantsNeedingSupport} {participantsNeedingSupport === 1 ? "learner may" : "learners may"} benefit from topic review
              </p>
            </div>
            <label className="relative block w-full sm:w-52">
              <span className="sr-only">Search quiz participants</span>
              <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Find a student"
                className="h-10 rounded-xl pl-9"
              />
            </label>
          </div>
          <div className="max-h-[min(60vh,620px)] space-y-2 overflow-y-auto pr-1">
            {filteredParticipants.map((participant) => (
              <details key={participant.user_id} className="group rounded-2xl border border-slate-200 bg-white open:border-blue-200 open:bg-blue-50/30">
                <summary className="flex min-h-16 cursor-pointer list-none items-center gap-3 p-3 [&::-webkit-details-marker]:hidden">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-blue-800">
                    <TrendingUp className="h-5 w-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-extrabold text-slate-900">{participant.display_name}</span>
                    <span className="mt-0.5 block text-xs text-slate-500">
                      {participant.correct}/{participant.total} correct · {participant.accuracy}% · {participant.score} pts
                    </span>
                  </span>
                  <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700 group-open:bg-blue-100 group-open:text-blue-800">
                    {participant.topics.length} topics
                  </span>
                  <ChevronDown aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-open:rotate-180" />
                </summary>
                <div className="space-y-3 border-t border-slate-100 px-3 py-4">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-10 w-full rounded-xl sm:w-auto"
                    disabled={downloadingReport || Boolean(downloadingParticipantId)}
                    onClick={() => void handleDownloadParticipant(participant)}
                  >
                    {downloadingParticipantId === participant.user_id
                      ? <LoaderCircle aria-hidden="true" className="mr-2 h-4 w-4 animate-spin" />
                      : <Download aria-hidden="true" className="mr-2 h-4 w-4" />}
                    {downloadingParticipantId === participant.user_id ? "Preparing learner PDF…" : "Download learner PDF"}
                  </Button>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {[
                      ["Answered", `${participant.answered}/${participant.total}`],
                      ["Incorrect", String(participant.incorrect)],
                      ["Unanswered", String(participant.unanswered)],
                      ["Accuracy", `${participant.accuracy}%`],
                      ["Score", `${participant.score} pts`],
                      ["Time used", participant.time_used_seconds === null
                        ? "Unavailable"
                        : `${Math.floor(participant.time_used_seconds / 60)}:${String(participant.time_used_seconds % 60).padStart(2, "0")}`],
                    ].map(([label, value]) => (
                      <div key={label} className="rounded-xl bg-slate-50 p-3">
                        <p className="text-[11px] font-semibold text-slate-500">{label}</p>
                        <p className="mt-1 text-sm font-extrabold text-slate-900">{value}</p>
                      </div>
                    ))}
                  </div>
                  {participant.topics.map((topic) => (
                    <div key={topic.topic}>
                      <div className="mb-1 flex items-start justify-between gap-2">
                        <span className="min-w-0 break-words text-xs font-semibold text-slate-700">{topic.topic}</span>
                        <span className="shrink-0 text-xs font-extrabold text-slate-700">{topic.correct}/{topic.total} · {topic.accuracy}%</span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-label={`${participant.display_name}: ${topic.topic}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={topic.accuracy}>
                        <div className={`h-full rounded-full ${topic.accuracy < 60 ? "bg-amber-500" : topic.accuracy >= 75 ? "bg-emerald-500" : "bg-blue-500"}`} style={{ width: `${topic.accuracy}%` }} />
                      </div>
                      {topic.answered < 3 && <p className="mt-1 text-[11px] text-slate-500">Early signal · {topic.answered} answered</p>}
                    </div>
                  ))}
                  {participant.question_review.length > 0 && (
                    <details className="rounded-xl border border-slate-200 bg-white">
                      <summary className="cursor-pointer p-3 text-sm font-bold text-slate-800">
                        Review answers ({participant.question_review.length} questions)
                      </summary>
                      <ol className="space-y-3 border-t border-slate-100 p-3">
                        {participant.question_review.map((question) => (
                          <li key={question.question_index} className="rounded-lg bg-slate-50 p-3">
                            <p className="text-xs font-bold text-slate-500">
                              Question {question.question_index + 1} · {question.topic}
                            </p>
                            {question.passage && <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{question.passage}</p>}
                            <p className="mt-2 text-sm font-semibold text-slate-900">{question.question_text}</p>
                            {question.diagram_url && (
                              <img
                                src={question.diagram_url}
                                alt={`Question ${question.question_index + 1} diagram`}
                                className="mt-2 max-h-48 rounded-lg object-contain"
                                loading="lazy"
                              />
                            )}
                            <ul className="mt-2 space-y-1">
                              {Object.entries(question.options).map(([key, text]) => (
                                <li key={key} className={`text-xs ${
                                  key === question.correct_answer
                                    ? "font-bold text-emerald-700"
                                    : key === question.selected_option
                                    ? "font-bold text-rose-700"
                                    : "text-slate-600"
                                }`}>
                                  {key}. {text}
                                  {key === question.correct_answer ? " · Correct answer" : ""}
                                  {key === question.selected_option ? " · Selected" : ""}
                                </li>
                              ))}
                            </ul>
                            {question.explanation && <p className="mt-2 text-xs text-slate-700">{question.explanation}</p>}
                            {question.exam_hint && <p className="mt-1 text-xs text-slate-500">{question.exam_hint}</p>}
                          </li>
                        ))}
                      </ol>
                    </details>
                  )}
                </div>
              </details>
            ))}
            {filteredParticipants.length === 0 && (
              <p className="rounded-xl bg-slate-50 p-4 text-center text-sm text-slate-600">
                {analytics.participants.length ? "No students match that search." : "No students took part in this quiz."}
              </p>
            )}
          </div>
        </section>
      </div>
    </section>
  );
};

export default LiveQuizHostAnalytics;
