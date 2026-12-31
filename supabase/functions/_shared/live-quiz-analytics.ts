export interface LiveQuizTopicStats {
  topic: string;
  correct: number;
  total: number;
  answered: number;
  accuracy: number;
  participants?: number;
}

export interface LiveQuizHostParticipantStats {
  user_id: string;
  display_name: string;
  score: number;
  correct: number;
  incorrect: number;
  total: number;
  answered: number;
  unanswered: number;
  accuracy: number;
  time_used_seconds: number | null;
  topics: LiveQuizTopicStats[];
  question_review: LiveQuizHostQuestionReview[];
}

export interface LiveQuizHostQuestionReview {
  question_index: number;
  topic: string;
  question_text: string;
  passage: string | null;
  diagram_url: string | null;
  options: Record<string, string>;
  selected_option: string | null;
  correct_answer: string | null;
  is_correct: boolean;
  answered: boolean;
  explanation: string | null;
  exam_hint: string | null;
}

export interface LiveQuizHostAnalytics {
  participants: LiveQuizHostParticipantStats[];
  topics: LiveQuizTopicStats[];
}

export interface LiveQuizStudentAnswerMetric {
  question_index: number;
  is_correct: boolean;
  selected_option?: string | null;
}

const normalizeTopic = (topic: string | null | undefined) =>
  topic?.trim() || "Other / topic not tagged";

const percentage = (correct: number, total: number) =>
  total > 0 ? Math.round((correct / total) * 100) : 0;

export function buildLiveQuizStudentTopicStats(
  questionTopics: readonly (string | null | undefined)[],
  answers: readonly LiveQuizStudentAnswerMetric[],
): LiveQuizTopicStats[] {
  const stats = new Map<string, LiveQuizTopicStats>();
  const answersByQuestion = new Map(answers.map((answer) => [answer.question_index, answer]));

  questionTopics.forEach((rawTopic, questionIndex) => {
    const topic = normalizeTopic(rawTopic);
    const current = stats.get(topic) ?? { topic, correct: 0, total: 0, answered: 0, accuracy: 0 };
    const answer = answersByQuestion.get(questionIndex);
    current.total += 1;
    if (answer?.selected_option) current.answered += 1;
    if (answer?.is_correct) current.correct += 1;
    current.accuracy = percentage(current.correct, current.total);
    stats.set(topic, current);
  });

  return [...stats.values()].sort((a, b) =>
    a.accuracy - b.accuracy || a.topic.localeCompare(b.topic)
  );
}
