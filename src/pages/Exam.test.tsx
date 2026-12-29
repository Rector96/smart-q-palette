import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Exam from "./Exam";

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  toast: vi.fn(),
  user: { id: "student-1" },
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({
          single: () => Promise.resolve({ data: null, error: null }),
        }),
      }),
    }),
    functions: { invoke: mocks.invoke },
  },
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: mocks.user }),
}));

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: mocks.toast }),
}));

vi.mock("@/hooks/useOnlinePresence", () => ({
  useOnlinePresence: vi.fn(),
}));

vi.mock("@/components/OnboardingTour", () => ({
  default: () => null,
  CBT_TOUR_STEPS: [],
  CBT_TOUR_STORAGE_KEY: "test-cbt-tour",
  useOnboardingTour: () => ({ active: false, start: vi.fn(), dismiss: vi.fn() }),
}));

vi.mock("@/components/ScientificCalculator", () => ({ default: () => null }));
vi.mock("@/components/SubscriptionModal", () => ({ default: () => null }));
vi.mock("@/components/Logo", () => ({ default: () => null }));
vi.mock("@/components/ExamSubmitOverlay", () => ({ default: () => null }));

class MockSpeechSynthesisUtterance {
  rate = 1;
  volume = 1;

  constructor(public text: string) {}
}

let speechIsActive = false;
const speech = {
  cancel: vi.fn(() => {
    speechIsActive = false;
  }),
  resume: vi.fn(),
  speak: vi.fn((utterance: MockSpeechSynthesisUtterance) => {
    if (utterance.text.trim() && utterance.volume > 0) speechIsActive = true;
  }),
};

const renderExam = (mode: "practice" | "cbt" | "mock") => {
  const subjects = mode === "mock"
    ? ["english", "mathematics", "physics", "chemistry"]
    : ["biology"];
  const counts = Object.fromEntries(subjects.map((subject) => [subject, 1]));
  const params = new URLSearchParams({
    mode,
    examination: "JAMB",
    year: "2015",
    subjects: subjects.join(","),
    counts: JSON.stringify(counts),
    count: String(subjects.length),
    timer: "60",
    start: "true",
  });

  return render(
    <MemoryRouter initialEntries={[`/exam?${params.toString()}`]}>
      <Routes>
        <Route path="/exam" element={<Exam />} />
      </Routes>
    </MemoryRouter>,
  );
};

const examQuestions = ["english", "mathematics", "physics", "chemistry", "biology"].map((subject) => ({
  id: `question-${subject}`,
  subject,
  topic: "Topic",
  difficulty: "medium",
  year: 2015,
  question_text: "Which option is shown?",
  options: [
    { label: "A", text: "Alpha response" },
    { label: "B", text: "Beta response" },
  ],
  passage: null,
  explanation: null,
  diagram_url: null,
  question_type: "objective",
  exam_hint: null,
}));

describe("Exam practice flow", () => {
  let originalScrollIntoView: HTMLElement["scrollIntoView"] | undefined;

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    originalScrollIntoView = HTMLElement.prototype.scrollIntoView;
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
      configurable: true,
      value: vi.fn(),
    });
    speechIsActive = false;
    vi.stubGlobal("speechSynthesis", speech);
    vi.stubGlobal("SpeechSynthesisUtterance", MockSpeechSynthesisUtterance);
    mocks.invoke.mockImplementation((_name: string, { body }: { body: { subjects: string[] } }) =>
      Promise.resolve({
        data: {
          session: {
            id: "session-1",
            started_at: new Date().toISOString(),
            allowed_duration_seconds: 3600,
          },
          questions: examQuestions.filter((question) => body.subjects.includes(question.subject)),
        },
        error: null,
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    if (originalScrollIntoView) {
      Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
        configurable: true,
        value: originalScrollIntoView,
      });
    } else {
      Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
    }
  });

  it.each(["practice", "cbt", "mock"] as const)(
    "cancels active narration on selection and deselection in %s mode",
    async (mode) => {
      renderExam(mode);

      const optionA = await screen.findByRole(
        "button",
        { name: /A\s*Alpha response/ },
        { timeout: 10_000 },
      );
      await waitFor(() => expect(speechIsActive).toBe(true));

      let cancelCount = speech.cancel.mock.calls.length;
      fireEvent.click(optionA);
      expect(speech.cancel).toHaveBeenCalledTimes(cancelCount + 1);
      expect(speechIsActive).toBe(false);
      expect(optionA).toHaveAttribute("aria-pressed", "true");

      fireEvent.click(screen.getAllByRole("button", { name: "Turn read aloud off" })[0]);
      fireEvent.click(screen.getAllByRole("button", { name: "Read question aloud" })[0]);
      await waitFor(() => expect(speechIsActive).toBe(true));

      cancelCount = speech.cancel.mock.calls.length;
      fireEvent.click(optionA);
      expect(speech.cancel).toHaveBeenCalledTimes(cancelCount + 1);
      expect(speechIsActive).toBe(false);
      await waitFor(() => expect(optionA).toHaveAttribute("aria-pressed", "false"));
    },
    15_000,
  );

  it("preserves the selected year when starting practice and hides the generated-question warning", async () => {
    const generatedQuestion = {
      ...examQuestions.find((question) => question.subject === "biology")!,
      question_source: "ai_generated",
    };
    mocks.invoke.mockResolvedValueOnce({
      data: {
        session: {
          id: "session-1",
          started_at: new Date().toISOString(),
          allowed_duration_seconds: 3600,
        },
        questions: [generatedQuestion],
      },
      error: null,
    });

    renderExam("practice");

    await screen.findByRole("button", { name: /A\s*Alpha response/ }, { timeout: 10_000 });
    expect(mocks.invoke).toHaveBeenCalledWith("cbt-start", expect.objectContaining({
      body: expect.objectContaining({
        examination: "JAMB",
        year: 2015,
        subjects: ["biology"],
      }),
    }));
    expect(screen.queryByText(/AI practice|not official past paper|answer unverified/)).not.toBeInTheDocument();
  });

  it("shows the student-reading preparation scene without changing the loading card classes", () => {
    mocks.invoke.mockImplementationOnce(() => new Promise(() => {}));
    renderExam("practice");

    expect(screen.getByRole("img", { name: "Student reading in a study room" })).toBeInTheDocument();
    const loadingCard = screen.getByRole("heading", { name: "Preparing Your Exam..." }).closest("section");
    expect(loadingCard?.className).toBe("w-full max-w-md rounded-2xl border border-slate-100 bg-white p-6 text-center shadow-lg sm:p-8");
  });
});
