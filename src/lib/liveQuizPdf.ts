import { jsPDF } from "jspdf";
import type {
  LiveQuizHostAnalytics,
  LiveQuizHostParticipantStats,
  LiveQuizTopicStats,
} from "../../supabase/functions/_shared/live-quiz-analytics";

export interface LiveQuizPdfMetadata {
  title: string;
  subject: string;
  roomCode: string;
  questionCount: number;
  completedAt: string | null;
}

const COLORS = {
  navy: [15, 35, 75] as const,
  blue: [37, 89, 190] as const,
  pale: [240, 245, 252] as const,
  ink: [31, 41, 55] as const,
  muted: [100, 116, 139] as const,
  line: [218, 226, 238] as const,
  amber: [180, 83, 9] as const,
  green: [4, 120, 87] as const,
};

const PAGE_MARGIN = 42;
const FOOTER_SPACE = 50;
const formatDate = (value: string | null) => {
  if (!value) return "Date not available";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Date not available"
    : new Intl.DateTimeFormat(undefined, { dateStyle: "long", timeStyle: "short" }).format(date);
};

const safeFilePart = (value: string) =>
  value
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .toLowerCase() || "quiz";

const loadLogo = async () => {
  const response = await fetch(`${import.meta.env.BASE_URL}logo-192.png`);
  if (!response.ok) throw new Error("The ROCKCBT logo could not be loaded for the PDF.");
  const image = await response.blob();
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string" && reader.result.startsWith("data:image/png")) {
        resolve(reader.result);
      } else {
        reject(new Error("The ROCKCBT logo could not be converted for the PDF."));
      }
    };
    reader.onerror = () => reject(new Error("The ROCKCBT logo could not be read for the PDF."));
    reader.readAsDataURL(image);
  });
};

const createDocument = (title: string) => {
  const doc = new jsPDF({ format: "a4", unit: "pt", compress: true });
  doc.setProperties({ title, subject: "Live quiz performance report", author: "ROCKCBT" });
  return doc;
};

const pageWidth = (doc: jsPDF) => doc.internal.pageSize.getWidth();
const pageHeight = (doc: jsPDF) => doc.internal.pageSize.getHeight();
const contentWidth = (doc: jsPDF) => pageWidth(doc) - PAGE_MARGIN * 2;
const contentBottom = (doc: jsPDF) => pageHeight(doc) - FOOTER_SPACE;

const addCoverHeader = (
  doc: jsPDF,
  logo: string,
  metadata: LiveQuizPdfMetadata,
  reportTitle: string,
) => {
  const width = pageWidth(doc);
  doc.setFillColor(...COLORS.navy);
  doc.rect(0, 0, width, 142, "F");
  doc.addImage(logo, "PNG", PAGE_MARGIN, 22, 46, 46);
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text("ROCKCBT", PAGE_MARGIN + 58, 42);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(208, 221, 246);
  doc.text("LIVE QUIZ PERFORMANCE", PAGE_MARGIN + 58, 58);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(17);
  doc.setTextColor(255, 255, 255);
  doc.text(reportTitle, PAGE_MARGIN, 95, { maxWidth: width - PAGE_MARGIN * 2 });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(221, 231, 248);
  doc.text(metadata.title, PAGE_MARGIN, 116, { maxWidth: width - PAGE_MARGIN * 2 });
  return 164;
};

const addContinuationHeader = (doc: jsPDF, reportTitle: string) => {
  doc.setFillColor(...COLORS.navy);
  doc.rect(0, 0, pageWidth(doc), 38, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(255, 255, 255);
  doc.text(`ROCKCBT  /  ${reportTitle.toUpperCase()}`, PAGE_MARGIN, 24);
  return 58;
};

const addFooter = (doc: jsPDF) => {
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page);
    const y = pageHeight(doc) - 30;
    doc.setDrawColor(...COLORS.line);
    doc.setLineWidth(0.7);
    doc.line(PAGE_MARGIN, y - 10, pageWidth(doc) - PAGE_MARGIN, y - 10);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(...COLORS.muted);
    doc.text("Confidential host report · ROCKCBT", PAGE_MARGIN, y);
    doc.text(`Page ${page} of ${pages}`, pageWidth(doc) - PAGE_MARGIN, y, { align: "right" });
  }
};

const ensureSpace = (doc: jsPDF, y: number, height: number, title: string) => {
  if (y + height <= contentBottom(doc)) return y;
  doc.addPage();
  return addContinuationHeader(doc, title);
};

const addSectionHeading = (doc: jsPDF, text: string, y: number, title: string) => {
  const nextY = ensureSpace(doc, y, 34, title);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(...COLORS.navy);
  doc.text(text, PAGE_MARGIN, nextY);
  doc.setDrawColor(...COLORS.line);
  doc.line(PAGE_MARGIN, nextY + 6, pageWidth(doc) - PAGE_MARGIN, nextY + 6);
  return nextY + 22;
};

const addParagraph = (doc: jsPDF, text: string, y: number, title: string) => {
  const lines = doc.splitTextToSize(text, contentWidth(doc)) as string[];
  const lineHeight = 13;
  const bottom = contentBottom(doc);
  let currentY = y;
  let lineIndex = 0;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(...COLORS.ink);

  while (lineIndex < lines.length) {
    const availableLines = Math.floor((bottom - currentY - 8) / lineHeight);

    if (availableLines < 1) {
      doc.addPage();
      currentY = addContinuationHeader(doc, title);
      continue;
    }

    const chunk = lines.slice(lineIndex, lineIndex + availableLines);
    doc.text(chunk, PAGE_MARGIN, currentY);

    currentY += chunk.length * lineHeight + 10;
    lineIndex += chunk.length;

    if (lineIndex < lines.length) {
      doc.addPage();
      currentY = addContinuationHeader(doc, title);
    }
  }

  return currentY;
};

const addMetadata = (doc: jsPDF, metadata: LiveQuizPdfMetadata, initialY: number) => {
  const y = initialY;
  const date = formatDate(metadata.completedAt);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...COLORS.muted);
  doc.text(`Room ${metadata.roomCode}   ·   ${metadata.questionCount} questions   ·   ${date}`, PAGE_MARGIN, y);
  return y + 24;
};

const addMetricCards = (
  doc: jsPDF,
  cards: Array<{ label: string; value: string }>,
  initialY: number,
  title: string,
) => {
  const y = ensureSpace(doc, initialY, 62, title);
  const gap = 10;
  const width = (contentWidth(doc) - gap * (cards.length - 1)) / cards.length;
  cards.forEach((card, index) => {
    const x = PAGE_MARGIN + index * (width + gap);
    doc.setFillColor(...COLORS.pale);
    doc.roundedRect(x, y, width, 52, 8, 8, "F");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(...COLORS.muted);
    doc.text(card.label.toUpperCase(), x + 12, y + 18);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(16);
    doc.setTextColor(...COLORS.navy);
    doc.text(card.value, x + 12, y + 40, { maxWidth: width - 24 });
  });
  return y + 68;
};

interface TableColumn {
  label: string;
  width: number;
  align?: "left" | "right";
}

const drawTable = (
  doc: jsPDF,
  columns: TableColumn[],
  rows: string[][],
  initialY: number,
  title: string,
) => {
  let y = initialY;

  const drawHeader = () => {
    y = ensureSpace(doc, y, 30, title);
    doc.setFillColor(...COLORS.pale);
    doc.roundedRect(PAGE_MARGIN, y, contentWidth(doc), 24, 4, 4, "F");
    let x = PAGE_MARGIN + 8;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(...COLORS.navy);
    columns.forEach((column) => {
      const textX = column.align === "right" ? x + column.width - 14 : x;
      doc.text(column.label.toUpperCase(), textX, y + 15, { align: column.align ?? "left" });
      x += column.width;
    });
    y += 30;
  };

  const startContinuationPage = () => {
    doc.addPage();
    y = addContinuationHeader(doc, title);
    drawHeader();
  };

  drawHeader();

  rows.forEach((row, rowIndex) => {
    const cells = columns.map((column, index) => {
      const value = row[index] || "—";
      return doc.splitTextToSize(value, Math.max(12, column.width - 16)) as string[];
    });

    const totalLines = Math.max(1, ...cells.map((lines) => lines.length));
    let lineOffset = 0;

    while (lineOffset < totalLines) {
      let availableHeight = contentBottom(doc) - y - 5;
      let availableLines = Math.floor((availableHeight - 12) / 10);

      if (availableLines < 1 || availableHeight < 25) {
        startContinuationPage();
        availableHeight = contentBottom(doc) - y - 5;
        availableLines = Math.floor((availableHeight - 12) / 10);
      }

      if (availableLines < 1) {
        throw new Error("PDF page has insufficient space for a table row.");
      }

      const chunkLines = Math.min(totalLines - lineOffset, availableLines);
      const height = Math.max(25, chunkLines * 10 + 12);

      if (height > availableHeight) {
        startContinuationPage();
        continue;
      }

      if (rowIndex % 2 === 1) {
        doc.setFillColor(249, 251, 254);
        doc.rect(PAGE_MARGIN, y - 3, contentWidth(doc), height, "F");
      }

      let x = PAGE_MARGIN + 8;
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(...COLORS.ink);

      cells.forEach((lines, index) => {
        const column = columns[index];
        const chunk = lines.slice(lineOffset, lineOffset + chunkLines);

        if (chunk.length > 0) {
          if (column.align === "right") {
            doc.text(chunk, x + column.width - 14, y + 10, { align: "right" });
          } else {
            doc.text(chunk, x, y + 10);
          }
        }

        x += column.width;
      });

      doc.setDrawColor(...COLORS.line);
      doc.setLineWidth(0.35);
      doc.line(PAGE_MARGIN, y + height - 3, pageWidth(doc) - PAGE_MARGIN, y + height - 3);

      y += height;
      lineOffset += chunkLines;

      if (lineOffset < totalLines) {
        startContinuationPage();
      }
    }
  });

  return y + 12;
};

const percentageLabel = (value: number) => `${Math.round(value)}%`;
const topicStrengths = (topics: LiveQuizTopicStats[]) =>
  topics.filter((topic) => topic.accuracy >= 75 && topic.answered >= 3);
const topicWeaknesses = (topics: LiveQuizTopicStats[]) =>
  topics.filter((topic) => topic.accuracy < 60 && topic.answered >= 3);

const makeReportName = (metadata: LiveQuizPdfMetadata, suffix: string) =>
  `rockcbt-${suffix}-${safeFilePart(metadata.subject)}-${safeFilePart(metadata.roomCode)}.pdf`;

export async function downloadLiveQuizCohortPdf(
  metadata: LiveQuizPdfMetadata,
  analytics: LiveQuizHostAnalytics,
) {
  const logo = await loadLogo();
  const doc = createDocument(`${metadata.title} — Cohort Performance Report`);
  let y = addCoverHeader(doc, logo, metadata, "Cohort performance summary");
  y = addMetadata(doc, metadata, y);

  const averageAccuracy = analytics.participants.length
    ? Math.round(analytics.participants.reduce((sum, participant) => sum + participant.accuracy, 0) / analytics.participants.length)
    : 0;
  y = addMetricCards(doc, [
    { label: "Learners", value: String(analytics.participants.length) },
    { label: "Average accuracy", value: percentageLabel(averageAccuracy) },
    { label: "Questions", value: String(metadata.questionCount) },
  ], y, "Cohort performance summary");

  const topicsWithAnswers = analytics.topics.filter((topic) => topic.answered > 0);
  const groupStrength = [...topicsWithAnswers].sort((a, b) => b.accuracy - a.accuracy)[0];
  const groupFocus = [...topicsWithAnswers].sort((a, b) => a.accuracy - b.accuracy)[0];
  const insight = groupFocus
    ? `Priority for revision: ${groupFocus.topic} (${percentageLabel(groupFocus.accuracy)} accuracy). ${
      groupStrength && groupStrength.topic !== groupFocus.topic
        ? `Strongest topic in this quiz: ${groupStrength.topic} (${percentageLabel(groupStrength.accuracy)}).`
        : "Review the topic breakdown below to identify areas where the group performed more consistently."
    }`
    : "There are no topic-level responses available for this quiz.";
  y = addSectionHeading(doc, "Overall learning analysis", y, "Cohort performance summary");
  y = addParagraph(doc, insight, y, "Cohort performance summary");
  y = addParagraph(
    doc,
    "Topic strengths and review priorities are based on this quiz only. Treat low-sample signals cautiously, especially where fewer than three answers were recorded.",
    y,
    "Cohort performance summary",
  );

  y = addSectionHeading(doc, "Group topic performance", y, "Cohort performance summary");
  y = drawTable(doc, [
    { label: "Topic", width: 205 },
    { label: "Correct / total", width: 90 },
    { label: "Accuracy", width: 78, align: "right" },
    { label: "Learners", width: contentWidth(doc) - 205 - 90 - 78, align: "right" },
  ], [...analytics.topics]
    .sort((a, b) => a.accuracy - b.accuracy || a.topic.localeCompare(b.topic))
    .map((topic) => [
      topic.topic,
      `${topic.correct} / ${topic.total}`,
      percentageLabel(topic.accuracy),
      String(topic.participants ?? analytics.participants.length),
    ]), y, "Cohort performance summary");

  y = addSectionHeading(doc, "Learner summary", y, "Cohort performance summary");
  const rankedParticipants = [...analytics.participants].sort((a, b) => b.score - a.score);
  y = drawTable(doc, [
    { label: "#", width: 28 },
    { label: "Learner", width: 137 },
    { label: "Score", width: 56, align: "right" },
    { label: "Accuracy", width: 62, align: "right" },
    { label: "Strength", width: 100 },
    { label: "Focus area", width: contentWidth(doc) - 28 - 137 - 56 - 62 - 100 },
  ], rankedParticipants.map((participant, index) => [
    String(index + 1),
    participant.display_name,
    `${participant.score} pts`,
    percentageLabel(participant.accuracy),
    topicStrengths(participant.topics).map((topic) => topic.topic).join(", ") || "Not enough data",
    topicWeaknesses(participant.topics).map((topic) => topic.topic).join(", ") || "No priority flagged",
  ]), y, "Cohort performance summary");

  addFooter(doc);
  doc.save(makeReportName(metadata, "cohort-report"));
}

export async function downloadLiveQuizParticipantPdf(
  metadata: LiveQuizPdfMetadata,
  participant: LiveQuizHostParticipantStats,
) {
  const logo = await loadLogo();
  const doc = createDocument(`${participant.display_name} — Individual Quiz Report`);
  let y = addCoverHeader(doc, logo, metadata, "Individual learner report");
  y = addMetadata(doc, metadata, y);
  y = addMetricCards(doc, [
    { label: "Learner", value: participant.display_name },
    { label: "Score", value: `${participant.score} points` },
    { label: "Accuracy", value: percentageLabel(participant.accuracy) },
  ], y, "Individual learner report");
  y = addMetricCards(doc, [
    { label: "Questions", value: String(participant.total) },
    { label: "Answered", value: String(participant.answered) },
    { label: "Correct", value: String(participant.correct) },
    { label: "Incorrect", value: String(participant.incorrect) },
    { label: "Unanswered", value: String(participant.unanswered) },
    {
      label: "Time used",
      value: participant.time_used_seconds === null
        ? "Unavailable"
        : `${Math.floor(participant.time_used_seconds / 60)}:${String(participant.time_used_seconds % 60).padStart(2, "0")}`,
    },
  ], y, "Individual learner report");

  const weaknesses = topicWeaknesses(participant.topics);
  const strengths = topicStrengths(participant.topics);
  y = addSectionHeading(doc, "Personalized performance guidance", y, "Individual learner report");
  y = addParagraph(
    doc,
    strengths.length
      ? `Demonstrated strengths: ${strengths.map((topic) => `${topic.topic} (${percentageLabel(topic.accuracy)})`).join(", ")}.`
      : "Strengths are still emerging. More answered questions will make topic-level patterns more reliable.",
    y,
    "Individual learner report",
  );
  y = addParagraph(
    doc,
    weaknesses.length
      ? `Recommended focus: revisit ${weaknesses.map((topic) => `${topic.topic} (${percentageLabel(topic.accuracy)})`).join(", ")}.`
      : "No high-confidence weak topic was identified in this quiz. Review the topic table below and continue practicing.",
    y,
    "Individual learner report",
  );
  y = addParagraph(
    doc,
    "Guidance reflects this quiz only. Topics with fewer than three answered questions are early signals, not firm conclusions.",
    y,
    "Individual learner report",
  );

  y = addSectionHeading(doc, "Topic-by-topic performance", y, "Individual learner report");
  y = drawTable(doc, [
    { label: "Topic", width: 185 },
    { label: "Correct / total", width: 94 },
    { label: "Answered", width: 70, align: "right" },
    { label: "Accuracy", width: 72, align: "right" },
    { label: "Assessment", width: contentWidth(doc) - 185 - 94 - 70 - 72 },
  ], [...participant.topics]
    .sort((a, b) => a.accuracy - b.accuracy || a.topic.localeCompare(b.topic))
    .map((topic) => [
      topic.topic,
      `${topic.correct} / ${topic.total}`,
      String(topic.answered),
      percentageLabel(topic.accuracy),
      topic.answered < 3 ? "Early signal" : topic.accuracy < 60 ? "Practice focus" : topic.accuracy >= 75 ? "Strength" : "Developing",
    ]), y, "Individual learner report");

  if (participant.question_review.length > 0) {
    y = addSectionHeading(doc, "Question review", y, "Individual learner report");
    y = drawTable(doc, [
      { label: "#", width: 25 },
      { label: "Question", width: contentWidth(doc) - 25 - 70 - 75 - 65 },
      { label: "Selected", width: 70 },
      { label: "Correct", width: 75 },
      { label: "Result", width: 65 },
    ], participant.question_review.map((question) => [
      String(question.question_index + 1),
      `${question.topic}: ${question.question_text}`,
      question.selected_option ?? "Unanswered",
      question.correct_answer ?? "Unavailable",
      question.is_correct ? "Correct" : question.answered ? "Incorrect" : "Unanswered",
    ]), y, "Individual learner report");

    for (const question of participant.question_review) {
      const options = Object.entries(question.options)
        .map(([key, text]) => `${key}. ${text}`)
        .join("  ");
      y = addParagraph(
        doc,
        `Question ${question.question_index + 1} options: ${options || "Unavailable"}. ${
          question.explanation ? `Explanation: ${question.explanation}` : ""
        } ${question.exam_hint ? `Hint: ${question.exam_hint}` : ""}`,
        y,
        "Individual learner report",
      );
    }
  }

  addFooter(doc);
  doc.save(makeReportName(metadata, `student-${safeFilePart(participant.display_name)}`));
}
