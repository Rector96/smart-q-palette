import { ArrowUpRight, BookOpenCheck, Sparkles, Target, TrendingUp } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import type { LiveQuizTopicStats } from "../../supabase/functions/_shared/live-quiz-analytics";

interface Props {
  subject: string;
  topics: LiveQuizTopicStats[];
}

const LiveQuizTopicReport = ({ subject, topics }: Props) => {
  const navigate = useNavigate();
  const supportedTopics = topics.filter((topic) => topic.topic !== "Other / topic not tagged");
  const focusTopics = supportedTopics.filter((topic) => topic.answered >= 3 && topic.accuracy < 60);
  const strengths = supportedTopics.filter((topic) => topic.answered >= 3 && topic.accuracy >= 75);
  const practiceTopic = focusTopics[0];

  return (
    <section
      aria-labelledby="live-quiz-topic-report-title"
      className="mx-auto mt-5 w-full max-w-5xl overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm"
    >
      <div className="grid gap-4 border-b border-slate-100 bg-gradient-to-br from-blue-50 via-white to-indigo-50 p-5 sm:p-7 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-100 px-3 py-1 text-xs font-bold text-blue-800">
            <Sparkles className="h-3.5 w-3.5" /> Your learning snapshot
          </span>
          <h2 id="live-quiz-topic-report-title" className="mt-3 text-xl font-extrabold tracking-tight text-slate-950 sm:text-2xl">
            Know what to build on next
          </h2>
          <p className="mt-1 max-w-xl text-sm leading-6 text-slate-600">
            A topic counts unanswered questions too. Treat small samples as an early signal, not a final verdict.
          </p>
        </div>
        <div className="flex gap-2">
          <div className="min-w-24 rounded-2xl border border-emerald-100 bg-white/90 p-3">
            <p className="flex items-center gap-1 text-xs font-semibold text-emerald-700"><TrendingUp className="h-3.5 w-3.5" /> Strengths</p>
            <p className="mt-1 text-2xl font-black text-slate-900">{strengths.length}</p>
          </div>
          <div className="min-w-24 rounded-2xl border border-amber-100 bg-white/90 p-3">
            <p className="flex items-center gap-1 text-xs font-semibold text-amber-700"><Target className="h-3.5 w-3.5" /> Focus areas</p>
            <p className="mt-1 text-2xl font-black text-slate-900">{focusTopics.length}</p>
          </div>
        </div>
      </div>

      {topics.length ? (
        <div className="grid gap-5 p-5 sm:p-7 lg:grid-cols-[minmax(0,1fr)_minmax(220px,0.72fr)]">
          <div className="min-w-0">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h3 className="text-sm font-extrabold text-slate-900">Topic-by-topic performance</h3>
              <span className="text-xs text-slate-500">{topics.length} {topics.length === 1 ? "area" : "areas"}</span>
            </div>
            <ul className="space-y-4">
              {topics.map((topic) => {
                const isWeak = topic.accuracy < 60;
                const isStrong = topic.accuracy >= 75;
                return (
                  <li key={topic.topic} className="min-w-0">
                    <div className="mb-1.5 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="break-words text-sm font-bold text-slate-800">{topic.topic}</p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {topic.correct} of {topic.total} correct · {topic.answered} answered
                          {topic.answered < 3 ? " · Early signal" : ""}
                        </p>
                      </div>
                      <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-extrabold ${
                        isWeak ? "bg-amber-100 text-amber-800" : isStrong ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-700"
                      }`}>
                        {topic.accuracy}%
                      </span>
                    </div>
                    <div
                      role="progressbar"
                      aria-label={`${topic.topic} accuracy`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={topic.accuracy}
                      className="h-2 overflow-hidden rounded-full bg-slate-100"
                    >
                      <div
                        className={`h-full rounded-full transition-[width] duration-500 ${
                          isWeak ? "bg-amber-500" : isStrong ? "bg-emerald-500" : "bg-blue-500"
                        }`}
                        style={{ width: `${topic.accuracy}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>

          <aside className="flex min-w-0 flex-col justify-center rounded-2xl border border-blue-100 bg-blue-50/70 p-4 sm:p-5">
            {practiceTopic ? (
              <>
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-blue-700 shadow-sm">
                  <BookOpenCheck className="h-5 w-5" />
                </span>
                <p className="mt-3 text-xs font-bold uppercase tracking-wider text-blue-700">A good next step</p>
                <h3 className="mt-1 break-words text-lg font-extrabold text-slate-950">{practiceTopic.topic}</h3>
                <p className="mt-1 text-sm leading-5 text-slate-600">
                  Try a focused practice set, review the explanations, then come back and see how you improve.
                </p>
                <Button
                  className="mt-4 min-h-11 w-full justify-between rounded-xl"
                  onClick={() => navigate(
                    `/select-subjects?mode=practice&subject=${encodeURIComponent(subject)}&topic=${encodeURIComponent(practiceTopic.topic)}`,
                  )}
                >
                  Practise this topic <ArrowUpRight className="h-4 w-4" />
                </Button>
              </>
            ) : strengths.length ? (
              <>
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-emerald-700 shadow-sm">
                  <TrendingUp className="h-5 w-5" />
                </span>
                <p className="mt-3 text-xs font-bold uppercase tracking-wider text-emerald-700">Keep it going</p>
                <h3 className="mt-1 text-lg font-extrabold text-slate-950">Strong work in {strengths[0].topic}</h3>
                <p className="mt-1 text-sm leading-5 text-slate-600">
                  Keep practising across the subject to maintain this progress and strengthen other areas.
                </p>
                <Button
                  variant="outline"
                  className="mt-4 min-h-11 w-full justify-between rounded-xl border-blue-200 bg-white"
                  onClick={() => navigate(`/select-subjects?mode=practice&subject=${encodeURIComponent(subject)}`)}
                >
                  Continue subject practice <ArrowUpRight className="h-4 w-4" />
                </Button>
              </>
            ) : (
              <>
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-blue-700 shadow-sm">
                  <Target className="h-5 w-5" />
                </span>
                <p className="mt-3 text-xs font-bold uppercase tracking-wider text-blue-700">Keep learning</p>
                <h3 className="mt-1 text-lg font-extrabold text-slate-950">More practice builds a clearer picture</h3>
                <p className="mt-1 text-sm leading-5 text-slate-600">
                  You have not missed a topic yet. Keep exploring the subject and use the breakdown to track progress.
                </p>
              </>
            )}
          </aside>
        </div>
      ) : (
        <div className="p-6 text-sm text-slate-600">
          Topic details were not included in this quiz, so we can’t make a reliable topic recommendation yet.
        </div>
      )}
    </section>
  );
};

export default LiveQuizTopicReport;
