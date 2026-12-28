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
}> }));

vi.mock("jspdf", () => ({
  jsPDF: class {
    texts: string[] = [];
    images: unknown[][] = [];
    savedFilename: string | null = null;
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
    text(text: string | string[]) { this.texts.push(...(Array.isArray(text) ? text : [text])); }
    splitTextToSize(text: string) { return [text]; }
    setDrawColor() {}
    setLineWidth() {}
    line() {}
    getNumberOfPages() { return 1; }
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
      total: 5,
      answered: 5,
      accuracy: 60,
      topics: [
        { topic: "Cell Biology", correct: 1, total: 3, answered: 3, accuracy: 33 },
        { topic: "Genetics", correct: 2, total: 2, answered: 2, accuracy: 100 },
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
    expect(document.savedFilename).toBe("rockcbt-student-amara-okafor-biology-abc123.pdf");
  });

  it("does not create an unbranded report when the logo cannot load", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, blob: vi.fn() }));
    await expect(downloadLiveQuizCohortPdf(metadata, analytics)).rejects.toThrow("ROCKCBT logo could not be loaded");
    expect(mocks.documents).toHaveLength(0);
  });
});
