import { decodeHTML } from "entities";
import { cleanQuestionExplanation, summarizeQuestionExplanation } from "./questionExplanation";

export interface ReadAloudOption {
  label: string;
  text: string;
}

export interface ReadAloudQuestion {
  question_text: string;
  passage?: string | null;
  options: readonly ReadAloudOption[];
}

const sentence = (value: string) => {
  const text = cleanSpeechText(value);
  if (!text) return "";
  return /[.!?…]$/.test(text) ? text : `${text}.`;
};

export const cleanSpeechText = (value: string) => {
  const text = decodeHTML(value
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div|li|h[1-6]|tr|blockquote|section|article)\s*>/gi, "\n")
    .replace(/<\/?[A-Za-z][^>]*>/g, " "))
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\[[^\]]*\]/g, "$1")
    .replace(/^\s*```[^\n]*\n?/gm, "")
    .replace(/```/g, "")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/`/g, "")
    .replace(/(\*\*|__|~~)(.*?)\1/g, "$2")
    .replace(/(^|[\s([{])\*([^*\n]+)\*(?=$|[\s)\]}.,!?])/g, "$1$2")
    .replace(/(^|[\s([{])_([^_\n]+)_(?=$|[\s)\]}.,!?])/g, "$1$2")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s{0,3}>\s?/gm, "")
    .replace(/^\s*(?:[-*+]\s+|\d+[.)]\s+)(?:\[[ xX]\]\s+)?/gm, "")
    .replace(/^\s*(?:[-*_]\s*){3,}$/gm, " ")
    .replace(/\\\(([\s\S]*?)\\\)|\\\[([\s\S]*?)\\\]/g, "$1$2")
    .replace(/\$\$([\s\S]*?)\$\$/g, "$1")
    .replace(/\$([^$\n]+)\$/g, "$1")
    .replace(/\\frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, "$1 divided by $2")
    .replace(/\\sqrt\s*\{([^{}]*)\}/g, "square root of $1")
    .replace(/\\(?:mathrm|text|mathbf)\s*\{([^{}]*)\}/g, "$1")
    .replace(/\\(?:times|cdot)\b/g, " times ")
    .replace(/\\div\b/g, " divided by ")
    .replace(/\\(?:leq|le)\b/g, " less than or equal to ")
    .replace(/\\(?:geq|ge)\b/g, " greater than or equal to ")
    .replace(/\\neq\b/g, " not equal to ")
    .replace(/\\pi\b/g, " pi ")
    .replace(/\\rightarrow\b/g, " leads to ")
    .replace(/[{}]/g, " ")
    .replace(/(\b[\w]+)\s*\^\s*(-?\d+)/g, "$1 to the power of $2")
    .replace(/([A-Za-z0-9)])²/g, "$1 squared")
    .replace(/([A-Za-z0-9)])³/g, "$1 cubed")
    .replace(/×/g, " times ")
    .replace(/÷/g, " divided by ")
    .replace(/±/g, " plus or minus ")
    .replace(/≤/g, " less than or equal to ")
    .replace(/≥/g, " greater than or equal to ")
    .replace(/≠/g, " not equal to ")
    .replace(/≈/g, " approximately ")
    .replace(/√/g, " square root of ")
    .replace(/∞/g, " infinity ")
    .replace(/∑/g, " sum ")
    .replace(/∫/g, " integral ")
    .replace(/∝/g, " proportional to ")
    .replace(/∴/g, " therefore ")
    .replace(/∵/g, " because ")
    .replace(/→/g, " leads to ")
    .replace(/π/g, " pi ")
    .replace(/°/g, " degrees ")
    .replace(/=/g, " equals ")
    .replace(/\+/g, " plus ")
    .replace(/</g, " less than ")
    .replace(/>/g, " greater than ")
    .replace(/&/g, " and ")
    .replace(/(?!©)\p{Extended_Pictographic}|\u200D/gu, " ")
    .replace(/\uFE0E|\uFE0F/g, "")
    .replace(/[•●▪◦◆◇★☆✓✔✕✖]/g, " ")
    .replace(/\|/g, " ")
    .replace(/\s*\n+\s*/g, ". ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/([,;:])(?=\S)/g, "$1 ")
    .replace(/([.!?])(?:\s*[.!?])+/g, "$1")
    .replace(/\s+/g, " ")
    .trim();

  return text;
};

export const buildQuestionAnnouncement = (
  question: ReadAloudQuestion,
  questionNumber: number,
) => {
  const sections = [`Question ${questionNumber}.`];
  const passage = question.passage?.trim();
  if (passage) sections.push(`Comprehension passage. ${sentence(passage)}`);
  const questionText = sentence(question.question_text);
  if (questionText) sections.push(questionText);
  if (question.options.length) sections.push("Answer options.");
  question.options.forEach((option) => {
    const label = cleanSpeechText(option.label);
    const text = sentence(option.text);
    if (label && text) sections.push(`Option ${label}. ${text}`);
  });

  return sections.join(" ");
};

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const removeCorrectAnswerIntroduction = (explanation: string, correctLabel: string) => {
  const label = escapeRegExp(correctLabel.trim());
  const introduction = new RegExp(
    `(^|[.!?]\\s+|\\n\\s*)(?:(?:conclusion|summary|in short|bottom line)\\s*[:—-]?\\s*)?(?:(?:hence|therefore|thus|so)\\s*[,;:]?\\s*)?(?:(?:the\\s+)?(?:correct\\s+)?answer\\s+(?:is\\s+)?)(?:option\\s+)?${label}\\b\\s*(?:[.,:;\\-–—]\\s*)?`,
    "gi",
  );
  return explanation.replace(introduction, "$1");
};

const isAnswerOnlySentence = (value: string, correctOption: ReadAloudOption) => {
  const normalize = (text: string) => cleanSpeechText(text)
    .replace(/[.!?…]+$/g, "")
    .trim()
    .toLowerCase();
  const sentenceText = normalize(value);
  const answerText = normalize(correctOption.text);
  const label = escapeRegExp(normalize(correctOption.label));
  const textAfterLabel = sentenceText.replace(
    new RegExp(`^(?:option\\s+)?${label}(?:\\s*[:.)-]\\s*|\\s+)`, "i"),
    "",
  );

  return !sentenceText ||
    sentenceText === answerText ||
    textAfterLabel === answerText ||
    sentenceText === `option ${normalize(correctOption.label)}` ||
    sentenceText === normalize(correctOption.label);
};

const extractFeedbackReason = (explanation: string | null | undefined, correctOption: ReadAloudOption) => {
  if (!explanation?.trim()) return "";

  const withoutAnswerIntroduction = removeCorrectAnswerIntroduction(
    cleanSpeechText(cleanQuestionExplanation(explanation)),
    correctOption.label,
  );
  const summary = summarizeQuestionExplanation(withoutAnswerIntroduction);
  const sentences = summary.match(/[^.!?]+(?:[.!?]+|$)/g) || [summary];

  return sentences
    .map((part) => part.trim())
    .filter((part) => !isAnswerOnlySentence(part, correctOption))
    .slice(0, 2)
    .join(" ");
};

export const buildPracticeFeedbackAnnouncement = (
  selectedOption: ReadAloudOption,
  correctOption: ReadAloudOption,
  explanation?: string | null,
) => {
  const isCorrect = selectedOption.label.trim().toUpperCase() === correctOption.label.trim().toUpperCase();
  const correctLabel = cleanSpeechText(correctOption.label);
  const parts = isCorrect
    ? ["Correct!"]
    : [`Wrong answer. The correct answer is Option ${correctLabel}. ${sentence(correctOption.text)}`];
  const reason = extractFeedbackReason(explanation, correctOption);
  if (reason) parts.push(sentence(reason.replace(/^[a-z]/, (letter) => letter.toUpperCase())));
  return parts.join(" ");
};
