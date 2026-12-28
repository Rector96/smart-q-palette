import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import LiveQuizHostHistory, { type LiveQuizHostHistoryRoom } from "./LiveQuizHostHistory";

const quizHistory: LiveQuizHostHistoryRoom[] = [{
  id: "room-1",
  room_code: "ABC123",
  subject: "Biology",
  quiz_type: "examination",
  examination: "JAMB",
  exam_year: 2026,
  num_questions: 20,
  created_at: "2026-12-27T14:00:00.000Z",
  ended_at: "2026-12-27T14:30:00.000Z",
  status: "ended",
  participant_count: 2,
  can_delete: true,
  participants: [
    { user_id: "student-1", display_name: "Amara Okafor", score: 180 },
    { user_id: "student-2", display_name: "Chinedu Adeyemi", score: 140 },
  ],
}];

describe("LiveQuizHostHistory", () => {
  it("shows every participant score and opens the full room report", () => {
    const onOpenReport = vi.fn();
    const HistoryScreen = () => {
      const navigate = useNavigate();
      return (
        <LiveQuizHostHistory
          history={quizHistory}
          loading={false}
          error=""
          deletingRoomId={null}
          onRetry={vi.fn()}
          onOpenReport={(roomCode) => {
            onOpenReport(roomCode);
            navigate(`/quiz-room/${roomCode}`);
          }}
          onDelete={vi.fn().mockResolvedValue(true)}
        />
      );
    };
    render(
      <MemoryRouter initialEntries={["/live-quiz"]}>
        <Routes>
          <Route path="/live-quiz" element={<HistoryScreen />} />
          <Route path="/quiz-room/:roomCode" element={<h1>Full host report</h1>} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByText("Review learner scores"));
    expect(screen.getByText("Amara Okafor")).toBeInTheDocument();
    expect(screen.getByText("180 pts")).toBeInTheDocument();
    expect(screen.getByText("Chinedu Adeyemi")).toBeInTheDocument();
    expect(screen.getByText("140 pts")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Open full topic report" }));
    expect(onOpenReport).toHaveBeenCalledWith("ABC123");
    expect(screen.getByRole("heading", { name: "Full host report" })).toBeInTheDocument();
  });

  it("offers a resume action for active rooms", () => {
    const activeRoom: LiveQuizHostHistoryRoom = {
      ...quizHistory[0],
      id: "room-open",
      room_code: "LIVE42",
      status: "live",
      ended_at: null,
      participants: [],
      participant_count: 3,
      can_delete: false,
    };
    const onOpenReport = vi.fn();
    render(
      <MemoryRouter>
        <LiveQuizHostHistory
          history={[activeRoom]}
          loading={false}
          error=""
          deletingRoomId={null}
          onRetry={vi.fn()}
          onOpenReport={onOpenReport}
          onDelete={vi.fn().mockResolvedValue(true)}
        />
      </MemoryRouter>,
    );

    expect(screen.getByRole("heading", { name: "Upcoming and active" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Resume quiz" }));
    expect(onOpenReport).toHaveBeenCalledWith("LIVE42");
    expect(screen.queryByText("Review learner scores")).not.toBeInTheDocument();
  });

  it("requires confirmation before permanently deleting a completed quiz", async () => {
    const onDelete = vi.fn().mockResolvedValue(true);
    render(
      <MemoryRouter>
        <LiveQuizHostHistory
          history={quizHistory}
          loading={false}
          error=""
          deletingRoomId={null}
          onRetry={vi.fn()}
          onOpenReport={vi.fn()}
          onDelete={onDelete}
        />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Delete quiz" }));
    expect(screen.getByRole("heading", { name: "Permanently delete this quiz?" })).toBeInTheDocument();
    expect(onDelete).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Delete permanently" }));
    expect(onDelete).toHaveBeenCalledWith("room-1");
  });

  it("shows loading, error, and empty states explicitly", () => {
    const { rerender } = render(
      <LiveQuizHostHistory history={[]} loading error="" deletingRoomId={null} onRetry={vi.fn()} onOpenReport={vi.fn()} onDelete={vi.fn()} />,
    );
    expect(screen.getByRole("status")).toHaveTextContent("Loading your past quizzes");

    rerender(
      <LiveQuizHostHistory history={[]} loading={false} error="History unavailable" deletingRoomId={null} onRetry={vi.fn()} onOpenReport={vi.fn()} onDelete={vi.fn()} />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("History unavailable");

    rerender(
      <LiveQuizHostHistory history={[]} loading={false} error="" deletingRoomId={null} onRetry={vi.fn()} onOpenReport={vi.fn()} onDelete={vi.fn()} />,
    );
    expect(screen.getByText("No hosted quizzes to show")).toBeInTheDocument();
  });
});
