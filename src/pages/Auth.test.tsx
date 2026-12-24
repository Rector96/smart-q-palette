import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import Auth from "./Auth";

const mocks = vi.hoisted(() => ({
  user: null as { id: string } | null,
  loading: false,
  signIn: vi.fn(),
  signUp: vi.fn(),
  toast: vi.fn(),
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: mocks.user,
    loading: mocks.loading,
    signIn: mocks.signIn,
    signUp: mocks.signUp,
  }),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      resetPasswordForEmail: vi.fn(),
      signInWithOAuth: vi.fn(),
    },
  },
}));

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: mocks.toast }),
}));

vi.mock("@/components/PageLoader", () => ({
  default: () => <div>Loading</div>,
}));

const renderAuthRoutes = (initialEntry: string) => render(
  <MemoryRouter initialEntries={[initialEntry]}>
    <Routes>
      <Route path="/auth" element={<Auth />} />
      <Route path="/dashboard" element={<h1>Dashboard home</h1>} />
      <Route path="/live-quiz" element={<h1>Live Quiz</h1>} />
    </Routes>
  </MemoryRouter>,
);

describe("Auth route", () => {
  afterEach(() => {
    mocks.user = null;
    mocks.loading = false;
    vi.clearAllMocks();
    window.history.replaceState({}, "", "/");
  });

  it("sends an authenticated visitor from auth to the dashboard", async () => {
    mocks.user = { id: "student-1" };

    renderAuthRoutes("/auth");

    expect(await screen.findByRole("heading", { name: "Dashboard home" })).toBeTruthy();
  });

  it("preserves an explicit protected-page redirect for authenticated visitors", async () => {
    mocks.user = { id: "student-1" };
    window.history.replaceState({}, "", "/auth?redirect=%2Flive-quiz");

    renderAuthRoutes("/auth?redirect=%2Flive-quiz");

    expect(await screen.findByRole("heading", { name: "Live Quiz" })).toBeTruthy();
  });

  it("redirects to the dashboard after login updates auth state", async () => {
    mocks.signIn.mockImplementation(async () => {
      mocks.user = { id: "student-1" };
      return { error: null };
    });

    renderAuthRoutes("/auth");
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "student@example.com" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "password123" } });
    fireEvent.click(screen.getByRole("button", { name: "Log in" }));

    expect(await screen.findByRole("heading", { name: "Dashboard home" })).toBeTruthy();
  });

  it("keeps signed-out visitors on the login page", () => {
    renderAuthRoutes("/auth");

    expect(screen.getByRole("heading", { name: "Welcome back" })).toBeTruthy();
  });
});
