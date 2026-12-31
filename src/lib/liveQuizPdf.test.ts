import { afterEach, describe, expect, it, vi } from "vitest";
import {
  downloadLiveQuizCohortPdf,
  downloadLiveQuizParticipantPdf,
  type LiveQuizPdfMetadata,
} from "./liveQuizPdf";

const mocks = vi.hoisted(() => ({ documents: [] as Array<{
  texts: string[];
  images: unknown[][];
  savedFilename: string | null;
  pageCount: number;
}> }));

vi.mock("jspdf", () => ({
  jsPDF: class {
    texts: string[] = [];
    images: unknown[][] = [];
    savedFilename: string | null = null;
    pageCount = 1;
    internal = { pageSize: { getWidth: () => 595, getHeight: () => 842 } };

    constructor() {
      mocks.documents.push(this);
    }

    setProperties() {}
    setFillColor() {}
    rect() {}
    roundedRect() {}
    addImage(...args: unknown[]) { this.images.push(args); }
    setTextColor() {}
    setFont() {}
    setFontSize() {}

    text(text: string | string[]) {
      this.texts.push(...(Array.isArray(text) ? text : [text]));
    }

    splitTextToSize(text: string, maxWidth: number) {
      const maxChars = Math.max(1, Math.floor(maxWidth / 4));
      const words = text.split(/\s+/);
      const lines: string[] = [];
      let line = "";

      words.forEach((word) => {
        if (word.length > maxChars) {
          if (line) {
            lines.push(line);
            line = "";
          }
          for (let index = 0; index < word.length; index += maxChars) {
            lines.push(word.slice(index, index + maxChars));
          }
          return;
        }

        const candidate = line ? `${line} ${word}` : word;
        if (candidate.length > maxChars) {
          lines.push(line);
          line = word;
        } else {
          line = candidate;
        }
      });

      if (line) lines.push(line);
      return lines.length ? lines : [""];
    }

    addPage() { this.pageCount += 1; }
    setDrawColor() {}
    setLineWidth() {}
    line() {}
    getNumberOfPages() { return this.pageCount; }
    setPage() {}
    save(filename: string) { this.savedFilename = filename; }
  },
}));

const pngDataUrl = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR4nGNgYAAAAAMAASsJTYQAAAAASUVORK5CYII=";

const metadata: LiveQuizPdfMetadata = {
  title: "JAMB 2026 · Biology",
  subject: "Biology",
  roomCode: "ABC123",
  questionCount: 5,
  completedAt: "2026-12-27T14:30:00.000Z",
};

const analytics = {
  topics: [
    { topic: "Cell Biology", correct: 1, total: 3, answered: 3, accuracy: 33, participants: 1 },
    { topic: "Genetics", correct: 3, total: 3, answered: 3, accuracy: 100, participants: 1 },
  ],
  participants: [
    {
      user_id: "student-1",
      display_name: "Amara Okafor",
      score: 30,
      correct: 3,
      incorrect: 2,
      total: 5,
      answered: 5,
      unanswered: 0,
      accuracy: 60,
      time_used_seconds: 125,
      topics: [
        { topic: "Cell Biology", correct: 1, total: 3, answered: 3, accuracy: 33 },
        { topic: "Genetics", correct: 2, total: 2, answered: 2, accuracy: 100 },
      ],
      question_review: [
        {
          question_index: 0,
          topic: "Cell Biology",
          question_text: "Which organelle produces energy?",
          passage: null,
          diagram_url: null,
          options: { A: "Nucleus", B: "Mitochondrion" },
          selected_option: "B",
          correct_answer: "B",
          is_correct: true,
          answered: true,
          explanation: "Mitochondria produce ATP.",
          exam_hint: null,
        },
      ],
    },
  ],
};

afterEach(() => {
  mocks.documents.splice(0, mocks.documents.length);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("live quiz PDF generation", () => {
  it("creates a branded cohort PDF containing overall and learner topic insights", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, blob: vi.fn().mockResolvedValue({}) }));
    vi.stubGlobal("FileReader", class {
      result: string | null = null;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      readAsDataURL() {
        this.result = pngDataUrl;
        this.onload?.();
      }
    });
    await downloadLiveQuizCohortPdf(metadata, analytics);

    const document = mocks.documents[0];
    expect(document.images[0]?.[0]).toBe(pngDataUrl);
    expect(document.texts.join(" ")).toContain("ROCKCBT");
    expect(document.texts.join(" ")).toContain("Cell Biology");
    expect(document.texts.join(" ")).toContain("Amara Okafor");
    expect(document.savedFilename).toBe("rockcbt-cohort-report-biology-abc123.pdf");
  });

  it("creates a separate individual PDF with a sanitized learner filename", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, blob: vi.fn().mockResolvedValue({}) }));
    vi.stubGlobal("FileReader", class {
      result: string | null = null;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      readAsDataURL() {
        this.result = pngDataUrl;
        this.onload?.();
      }
    });
    await downloadLiveQuizParticipantPdf(metadata, analytics.participants[0]);

    const document = mocks.documents[0];
    expect(document.texts.join(" ")).toContain("Amara Okafor");
    expect(document.texts.join(" ")).toContain("Recommended focus");
    expect(document.texts.join(" ")).toContain("INCORRECT");
    expect(document.texts.join(" ")).toContain("2:05");
    expect(document.texts.join(" ")).toContain("Which organelle produces energy?");
    expect(document.texts.join(" ")).toContain("Mitochondria produce ATP.");
    expect(document.savedFilename).toBe("rockcbt-student-amara-okafor-biology-abc123.pdf");
  });

  it("continues very long explanations across PDF pages", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, blob: vi.fn().mockResolvedValue({}) }));
    vi.stubGlobal("FileReader", class {
      result: string | null = null;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      readAsDataURL() {
        this.result = pngDataUrl;
        this.onload?.();
      }
    });

    const longExplanation = Array.from({ length: 1800 }, (_, index) => `explanation${index}`).join(" ");
    const participant = {
      ...analytics.participants[0],
      question_review: [{
        ...analytics.participants[0].question_review[0],
        explanation: longExplanation,
      }],
    };

    await downloadLiveQuizParticipantPdf(metadata, participant);

    const document = mocks.documents[0];
    expect(document.pageCount).toBeGreaterThan(1);
    expect(document.texts.join(" ")).toContain("explanation1799");
  });

  it("splits oversized question-table rows across PDF pages", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, blob: vi.fn().mockResolvedValue({}) }));
    vi.stubGlobal("FileReader", class {
      result: string | null = null;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      readAsDataURL() {
        this.result = pngDataUrl;
        this.onload?.();
      }
    });

    const longQuestion = Array.from({ length: 1000 }, (_, index) => `question${index}`).join(" ");
    const participant = {
      ...analytics.participants[0],
      question_review: [{
        ...analytics.participants[0].question_review[0],
        question_text: longQuestion,
      }],
    };

    await downloadLiveQuizParticipantPdf(metadata, participant);

    const document = mocks.documents[0];
    expect(document.pageCount).toBeGreaterThan(1);
    expect(document.texts.join(" ")).toContain("question999");
    expect(document.texts.filter((text) => text === "QUESTION").length).toBeGreaterThan(1);
  });
  it("does not create an unbranded report when the logo cannot load", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, blob: vi.fn() }));
    await expect(downloadLiveQuizCohortPdf(metadata, analytics)).rejects.toThrow("ROCKCBT logo could not be loaded");
    expect(mocks.documents).toHaveLength(0);
  });
});
