import { describe, expect, it } from "vitest";
import { buildLiveQuizStudentTopicStats } from "../../supabase/functions/_shared/live-quiz-analytics";

describe("live quiz analytics", () => {
  it("counts unanswered questions against topic accuracy without calling them answered", () => {
    expect(buildLiveQuizStudentTopicStats(
      ["Algebra", "Algebra", "Geometry"],
      [
        { question_index: 0, is_correct: true, selected_option: "A" },
        { question_index: 1, is_correct: false, selected_option: null },
      ],
    )).toEqual(expect.arrayContaining([
      { topic: "Algebra", correct: 1, total: 2, answered: 1, accuracy: 50 },
      { topic: "Geometry", correct: 0, total: 1, answered: 0, accuracy: 0 },
    ]));
  });

  it("groups missing topic labels instead of silently dropping those questions", () => {
    expect(buildLiveQuizStudentTopicStats(
      [null, "  ", "Mechanics"],
      [],
    )).toEqual(expect.arrayContaining([
      { topic: "Other / topic not tagged", correct: 0, total: 2, answered: 0, accuracy: 0 },
      { topic: "Mechanics", correct: 0, total: 1, answered: 0, accuracy: 0 },
    ]));
  });
});
