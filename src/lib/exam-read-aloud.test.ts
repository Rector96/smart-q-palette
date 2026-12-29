import { describe, expect, it } from "vitest";
import {
  buildPracticeFeedbackAnnouncement,
  buildQuestionAnnouncement,
  cleanSpeechText,
} from "./exam-read-aloud";

describe("exam read-aloud announcements", () => {
  it("announces the question number, passage, question, then displayed options in order", () => {
    const announcement = buildQuestionAnnouncement({
      passage: "Read this passage first.",
      question_text: "Which option follows?",
      options: [
        { label: "C", text: "The third choice." },
        { label: "A", text: "The first choice." },
      ],
    }, 7);

    expect(announcement.match(/Question 7/g)).toHaveLength(1);
    expect(announcement).toBe(
      "Question 7. Comprehension passage. Read this passage first. Which option follows? Answer options. Option C. The third choice. Option A. The first choice.",
    );
    expect(announcement.indexOf("Question 7.")).toBeLessThan(announcement.indexOf("Comprehension passage."));
    expect(announcement.indexOf("Comprehension passage.")).toBeLessThan(announcement.indexOf("Which option follows?"));
    expect(announcement.indexOf("Which option follows?")).toBeLessThan(announcement.indexOf("Answer options."));
    expect(announcement.indexOf("Option C.")).toBeLessThan(announcement.indexOf("Option A."));
  });

  it("cleans Markdown, HTML, entities, emoji, and decorative symbols while keeping math meaningful", () => {
    const text = cleanSpeechText(
      "## **Heat** &amp; <strong>light</strong> 🔥\n- [x] 2 × 3 = 6; x² ≤ 4 ★",
    );

    expect(text).toBe("Heat and light. 2 times 3 equals 6; x squared less than or equal to 4");
    expect(text).not.toMatch(/[🔥★#*]/u);
  });

  it("preserves spoken conversions for division, cubed, inequalities, and square roots", () => {
    expect(cleanSpeechText("6 ÷ 2; 3³; √16; 2 > 1; 1 < 2; 5 ≠ 4")).toBe(
      "6 divided by 2; 3 cubed; square root of 16; 2 greater than 1; 1 less than 2; 5 not equal to 4",
    );
  });

  it("decodes named and numeric HTML entities", () => {
    expect(cleanSpeechText("R&amp;D&nbsp;&mdash; &copy; &rsquo; &#x3C; 2 &#62; 1")).toBe(
      "R and D — © ’ less than 2 greater than 1",
    );
  });

  it("gives a short reason for correct answers", () => {
    const announcement = buildPracticeFeedbackAnnouncement(
      { label: "C", text: "The correct choice." },
      { label: "C", text: "The correct choice." },
      "First, identify the relevant rule. Then apply it to the example and compare the resulting values.",
    );

    expect(announcement).toBe(
      "Correct! First, identify the relevant rule. Then apply it to the example and compare the resulting values.",
    );
  });

  it("identifies the correct option and gives one short reason for wrong answers", () => {
    const announcement = buildPracticeFeedbackAnnouncement(
      { label: "A", text: "My choice." },
      { label: "C", text: "The correct choice." },
      "First, identify the relevant rule. Then apply it to the example and compare the resulting values.",
    );

    expect(announcement).toBe(
      "Wrong answer. The correct answer is Option C. The correct choice. First, identify the relevant rule. Then apply it to the example and compare the resulting values.",
    );
  });

  it("uses meaningful reasoning instead of repeating an answer-only conclusion", () => {
    const explanation = [
      "**Conclusion:** Hence, the correct answer is C. Somatic.",
      "The somatic nervous system controls voluntary movement.",
    ].join(" ");

    expect(buildPracticeFeedbackAnnouncement(
      { label: "C", text: "Somatic" },
      { label: "C", text: "Somatic" },
      explanation,
    )).toBe("Correct! The somatic nervous system controls voluntary movement.");

    expect(buildPracticeFeedbackAnnouncement(
      { label: "A", text: "Autonomic" },
      { label: "C", text: "Somatic" },
      explanation,
    )).toBe(
      "Wrong answer. The correct answer is Option C. Somatic. The somatic nervous system controls voluntary movement.",
    );
  });

  it("keeps reasoning that follows a correct-answer lead-in in the same sentence", () => {
    expect(buildPracticeFeedbackAnnouncement(
      { label: "C", text: "Somatic" },
      { label: "C", text: "Somatic" },
      "Hence, the correct answer is C because the somatic nervous system controls voluntary movement.",
    )).toBe("Correct! Because the somatic nervous system controls voluntary movement.");
  });

  it("does not mistake an answer-only conclusion for an explanation", () => {
    const explanation = "Hence, the correct answer is C. Somatic.";

    expect(buildPracticeFeedbackAnnouncement(
      { label: "C", text: "Somatic" },
      { label: "C", text: "Somatic" },
      explanation,
    )).toBe("Correct!");

    expect(buildPracticeFeedbackAnnouncement(
      { label: "A", text: "Autonomic" },
      { label: "C", text: "Somatic" },
      explanation,
    )).toBe("Wrong answer. The correct answer is Option C. Somatic.");
  });

  it("does not invent an explanation when none was supplied", () => {
    const announcement = buildPracticeFeedbackAnnouncement(
      { label: "B", text: "Selected." },
      { label: "B", text: "Correct." },
    );

    expect(announcement).toBe("Correct!");
  });
});
