import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import TakeExam from "./TakeExam";

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  toast: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: mocks.invoke } },
}));

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: mocks.toast }),
}));

class MockSpeechSynthesisUtterance {
  rate = 1;
  volume = 1;

  constructor(public text: string) {}
}

let speechIsActive = false;
const speechEvents: string[] = [];
const speech = {
  cancel: vi.fn(() => {
    speechEvents.push("cancel");
    speechIsActive = false;
  }),
  resume: vi.fn(() => speechEvents.push("resume")),
  speak: vi.fn((utterance: MockSpeechSynthesisUtterance) => {
    speechEvents.push(`speak:${utterance.text}`);
    if (utterance.text.trim() && utterance.volume > 0) speechIsActive = true;
  }),
};

const getSpokenTexts = () => speech.speak.mock.calls
  .map(([utterance]) => utterance.text)
  .filter((text) => text.trim());

const examQuestions = [
  {
    question_text: "First question?",
    passage: "First passage.",
    option_a: "First A.",
    option_b: "First B.",
    option_c: "First C.",
    option_d: "First D.",
  },
  {
    question_text: "Second question?",
    option_a: "Second A.",
    option_b: "Second B.",
    option_c: "Second C.",
    option_d: "Second D.",
  },
];

const renderTakeExam = () => render(
  <MemoryRouter initialEntries={["/exam/SHARE123"]}>
    <Routes>
      <Route path="/exam/:code" element={<TakeExam />} />
    </Routes>
  </MemoryRouter>,
);

describe("TakeExam Read Aloud", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    speechIsActive = false;
    speechEvents.length = 0;
    vi.stubGlobal("speechSynthesis", speech);
    vi.stubGlobal("SpeechSynthesisUtterance", MockSpeechSynthesisUtterance);
    mocks.invoke.mockImplementation((_name: string, { body }: { body: { action: string } }) =>
      Promise.resolve(body.action === "get"
        ? {
            data: {
              ok: true,
              exam: {
                id: "shared-exam",
                title: "Shared Biology Exam",
                instructions: null,
                duration_minutes: 15,
                expires_at: null,
                questions: examQuestions,
              },
            },
            error: null,
          }
        : { data: { ok: true, score: 1, review: [] }, error: null }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("announces displayed custom-exam content and cancels speech on navigation, toggle, submit, and unmount", async () => {
    const view = renderTakeExam();

    await screen.findByText("Shared Biology Exam");
    fireEvent.change(screen.getByPlaceholderText("Enter your name"), { target: { value: "Student" } });
    fireEvent.click(screen.getByRole("button", { name: "Start Exam" }));
    expect(screen.getByRole("button", { name: "Turn read aloud off" })).toHaveAttribute("aria-pressed", "true");

    const firstQuestionSpeech = "Question 1. Comprehension passage. First passage. First question? Answer options. Option A. First A. Option B. First B. Option C. First C. Option D. First D.";
    await waitFor(() => {
      expect(speech.speak).toHaveBeenLastCalledWith(expect.objectContaining({
        text: firstQuestionSpeech,
      }));
    });
    expect(speech.resume).toHaveBeenCalledTimes(1);
    expect(speechEvents.slice(0, 3)).toEqual(["cancel", "resume", "speak: "]);
    expect(speech.speak.mock.calls[0]?.[0]).toMatchObject({ text: " ", volume: 0 });
    expect(speech.speak.mock.calls[1]?.[0]?.text).toBe(firstQuestionSpeech);
    expect(getSpokenTexts().filter((text) => text.startsWith("Question 1."))).toHaveLength(1);

    const speechCountAfterQuestion = speech.speak.mock.calls.length;
    const cancelCountBeforeAnswer = speech.cancel.mock.calls.length;
    expect(speechIsActive).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Option A: First A." }));
    expect(speech.cancel.mock.calls.length).toBeGreaterThan(cancelCountBeforeAnswer);
    expect(speechIsActive).toBe(false);
    expect(speech.speak).toHaveBeenCalledTimes(speechCountAfterQuestion);
    expect(screen.getByText("Question 1 of 2")).toBeInTheDocument();
    expect(screen.queryByText(/correct|incorrect/i)).toBeNull();

    const cancelCountBeforeNavigation = speech.cancel.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: /Next/ }));
    await waitFor(() => {
      expect(speech.speak).toHaveBeenLastCalledWith(expect.objectContaining({
        text: "Question 2. Second question? Answer options. Option A. Second A. Option B. Second B. Option C. Second C. Option D. Second D.",
      }));
    });
    expect(speech.cancel.mock.calls.length).toBeGreaterThan(cancelCountBeforeNavigation);

    const cancelCountBeforeToggle = speech.cancel.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Turn read aloud off" }));
    expect(speech.cancel.mock.calls.length).toBeGreaterThan(cancelCountBeforeToggle);
    expect(screen.getByRole("button", { name: "Turn read aloud on" })).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(screen.getByRole("button", { name: "Turn read aloud on" }));
    await waitFor(() => {
      expect(getSpokenTexts().filter((text) => text.startsWith("Question 2."))).toHaveLength(2);
    });
    expect(getSpokenTexts().filter((text) => text.startsWith("Question 2."))).toHaveLength(2);

    const cancelCountBeforeSubmit = speech.cancel.mock.calls.length;
    const speechCountBeforeSubmit = getSpokenTexts().length;
    fireEvent.click(screen.getByRole("button", { name: /Submit/ }));
    await screen.findByText("Student, you scored 1/2");
    expect(speech.cancel.mock.calls.length).toBeGreaterThan(cancelCountBeforeSubmit);
    expect(getSpokenTexts()).toHaveLength(speechCountBeforeSubmit);
    expect(speechIsActive).toBe(false);
    expect(mocks.invoke).toHaveBeenCalledWith("custom-exam", expect.objectContaining({
      body: expect.objectContaining({ action: "submit", answers: { 0: "A" } }),
    }));

    const cancelCountBeforeUnmount = speech.cancel.mock.calls.length;
    view.unmount();
    expect(speech.cancel.mock.calls.length).toBeGreaterThan(cancelCountBeforeUnmount);
  });
});
