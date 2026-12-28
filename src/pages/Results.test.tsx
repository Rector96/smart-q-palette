import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Results from "./Results";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  toast: vi.fn(),
  user: { id: "student-1" },
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: mocks.from,
    functions: { invoke: vi.fn() },
  },
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: mocks.user }),
}));

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: mocks.toast }),
}));

vi.mock("@/components/CBTResultSharePanel", () => ({ default: () => null }));
vi.mock("@/components/ExamSubmitOverlay", () => ({ default: () => null }));

const session = {
  id: "session-1",
  user_id: "student-1",
  mode: "cbt",
  subjects: ["Biology"],
  total_questions: 0,
  correct_answers: 0,
  score_percentage: 0,
  duration_seconds: 0,
  allowed_duration_seconds: 3600,
  subject_question_counts: {},
  completed: true,
  started_at: "2026-12-27T14:00:00.000Z",
  completed_at: "2026-12-27T14:30:00.000Z",
  examination: "JAMB",
  exam_year: 2026,
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.from.mockImplementation((table: string) => {
    const response = table === "exam_sessions"
      ? { data: session, error: null }
      : table === "profiles"
        ? { data: { full_name: "Student" }, error: null }
        : table === "referral_profiles"
          ? { data: { referral_code: "STUDENT1" }, error: null }
          : { data: [], error: null };
    const query = {
      select: () => query,
      eq: () => query,
      single: () => Promise.resolve(response),
      maybeSingle: () => Promise.resolve(response),
      order: () => Promise.resolve(response),
      in: () => Promise.resolve(response),
    };
    return query;
  });
});

const renderResults = () => render(
  <MemoryRouter initialEntries={["/results/session-1"]}>
    <Routes>
      <Route path="/results/:sessionId" element={<Results />} />
      <Route path="/dashboard" element={<h1>Dashboard page</h1>} />
    </Routes>
  </MemoryRouter>,
);

describe("CBT results navigation", () => {
  it("takes the back control to the dashboard instead of reopening the completed exam", async () => {
    renderResults();

    fireEvent.click(await screen.findByRole("button", { name: "Back to dashboard" }));

    expect(await screen.findByRole("heading", { name: "Dashboard page" })).toBeInTheDocument();
  });

  it("provides a direct dashboard exit from the result actions", async () => {
    renderResults();

    fireEvent.click(await screen.findByRole("button", { name: "Dashboard" }));

    expect(await screen.findByRole("heading", { name: "Dashboard page" })).toBeInTheDocument();
  });
});
