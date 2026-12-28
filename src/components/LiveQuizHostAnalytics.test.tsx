import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import LiveQuizHostAnalytics from "./LiveQuizHostAnalytics";

const mocks = vi.hoisted(() => ({
  downloadLiveQuizCohortPdf: vi.fn(),
  downloadLiveQuizParticipantPdf: vi.fn(),
  toast: vi.fn(),
}));

vi.mock("@/lib/liveQuizPdf", () => ({
  downloadLiveQuizCohortPdf: mocks.downloadLiveQuizCohortPdf,
  downloadLiveQuizParticipantPdf: mocks.downloadLiveQuizParticipantPdf,
}));

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: mocks.toast }),
}));

const report = {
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

beforeEach(() => {
  vi.clearAllMocks();
  mocks.downloadLiveQuizCohortPdf.mockResolvedValue(undefined);
  mocks.downloadLiveQuizParticipantPdf.mockResolvedValue(undefined);
});

describe("LiveQuizHostAnalytics PDF exports", () => {
  it("requests a cohort summary PDF and confirms success", async () => {
    render(<LiveQuizHostAnalytics analytics={analytics} report={report} />);

    fireEvent.click(screen.getByRole("button", { name: "Download quiz summary" }));

    await waitFor(() => {
      expect(mocks.downloadLiveQuizCohortPdf).toHaveBeenCalledWith(report, analytics);
    });
    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Quiz summary downloaded" }));
  });

  it("downloads an individual report only for the expanded learner", async () => {
    render(<LiveQuizHostAnalytics analytics={analytics} report={report} />);
    fireEvent.click(screen.getByText("Amara Okafor"));
    fireEvent.click(screen.getByRole("button", { name: "Download learner PDF" }));

    await waitFor(() => {
      expect(mocks.downloadLiveQuizParticipantPdf).toHaveBeenCalledWith(report, analytics.participants[0]);
    });
    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Learner report downloaded" }));
  });

  it("surfaces logo or PDF generation failures to the host", async () => {
    mocks.downloadLiveQuizCohortPdf.mockRejectedValue(new Error("Logo unavailable"));
    render(<LiveQuizHostAnalytics analytics={analytics} report={report} />);

    fireEvent.click(screen.getByRole("button", { name: "Download quiz summary" }));

    await waitFor(() => {
      expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({
        title: "Could not create quiz summary",
        description: "Logo unavailable",
        variant: "destructive",
      }));
    });
  });
});
