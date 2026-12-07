import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AdminAuditLog from "./AdminAuditLog";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  toast: vi.fn(),
  useAdmin: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: mocks.from },
}));

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: mocks.toast }),
}));

vi.mock("@/hooks/useAdmin", () => ({
  useAdmin: mocks.useAdmin,
}));

describe("AdminAuditLog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.useAdmin.mockReturnValue({ isAdmin: true, loading: false });
  });

  it("renders system audit entries with no actor ID", async () => {
    const query = {
      select: vi.fn(),
      order: vi.fn(),
      limit: vi.fn(),
    };
    query.select.mockReturnValue(query);
    query.order.mockReturnValue(query);
    query.limit.mockResolvedValue({
      data: [{
        id: "entry-1",
        actor_user_id: null,
        target_user_id: null,
        action: "user.subscription_changed",
        details: { source: "system" },
        created_at: "2026-12-07T10:00:00.000Z",
      }],
      error: null,
    });
    mocks.from.mockReturnValue(query);

    render(
      <MemoryRouter>
        <AdminAuditLog />
      </MemoryRouter>,
    );

    expect(await screen.findByText("System")).toBeInTheDocument();
    expect(screen.getByText("Subscription access changed")).toBeInTheDocument();
  });
});
