import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import PWAInstallButton from "./PWAInstallButton";

describe("PWAInstallButton", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("does not render when launched in standalone mode", () => {
    vi.stubGlobal("matchMedia", vi.fn().mockReturnValue({ matches: true }));

    render(<PWAInstallButton />);

    expect(screen.queryByRole("button", { name: "Install ROCKCBT app" })).toBeNull();
  });

  it("hides the install button when the app is installed", () => {
    render(<PWAInstallButton />);

    expect(screen.getByRole("button", { name: "Install ROCKCBT app" })).toBeTruthy();

    act(() => {
      window.dispatchEvent(new Event("appinstalled"));
    });

    expect(screen.queryByRole("button", { name: "Install ROCKCBT app" })).toBeNull();
    expect(screen.queryByText("ROCKCBT Installed")).toBeNull();
  });

  it("hides the install button after an accepted install prompt", async () => {
    render(<PWAInstallButton />);

    const installEvent = new Event("beforeinstallprompt");
    Object.assign(installEvent, {
      prompt: vi.fn().mockResolvedValue(undefined),
      userChoice: Promise.resolve({ outcome: "accepted" as const, platform: "web" }),
    });

    act(() => {
      window.dispatchEvent(installEvent);
    });

    fireEvent.click(screen.getByRole("button", { name: "Install ROCKCBT app" }));

    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Install ROCKCBT app" })).toBeNull();
    });
  });
});
