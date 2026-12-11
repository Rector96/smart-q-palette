export const cleanQuestionExplanation = (value?: string | null) =>
  (value || "")
    .replace(/^\s*(?:(?:matches\s+pdf\s+answer\s+key|independently\s+verified)[^:]*):\s*/i, "")
    .trim();

export const summarizeQuestionExplanation = (value?: string | null) => {
  const explanation = cleanQuestionExplanation(value);
  if (!explanation) return "";

  const conclusion = explanation.match(
    /(?:^|\n)\s*(?:\d+[.)]\s*)?(?:\*\*)?(?:conclusion|summary|in short|bottom line)(?:\*\*)?\s*[:—-]?\s*([\s\S]*)/i,
  );
  const paragraphs = explanation.split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean);
  const source = conclusion?.[1] || paragraphs[paragraphs.length - 1] || explanation;
  const plainText = source
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/^\s*(?:#{1,6}\s*|\d+[.)]\s*|[-*]\s*)/gm, "")
    .replace(/[`*_#]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const sentences = plainText.match(/[^.!?]+[.!?]+/g)?.map((sentence) => sentence.trim()) || [plainText];
  const summary = conclusion ? sentences[0] : sentences.slice(-2).join(" ");

  if (summary.length <= 200) return summary;
  const shortened = summary.slice(0, 200);
  const lastWordBoundary = shortened.lastIndexOf(" ");
  return `${shortened.slice(0, lastWordBoundary > 0 ? lastWordBoundary : 200).trimEnd()}…`;
};
