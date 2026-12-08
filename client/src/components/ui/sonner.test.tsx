import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { Toaster } from "./sonner";

/* Fix desk 0152: sonner pauses a notice while the pointer rests on it,
   and ours sit over the booking panel, so they never left. */
describe("Toaster hard limit", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    act(() => {
      toast.dismiss();
      vi.runOnlyPendingTimers();
    });
    vi.useRealTimers();
  });

  it("removes a notice the pointer is resting on once its limit passes", () => {
    render(
      <ThemeProvider>
        <Toaster />
      </ThemeProvider>
    );
    act(() => {
      toast.success("Appointment updated");
      vi.advanceTimersByTime(50);
    });
    expect(screen.getByText("Appointment updated")).toBeInTheDocument();

    // Hover the stack: sonner pauses its own countdown from here on.
    const list = document.querySelector("[data-sonner-toaster]")!;
    fireEvent.mouseEnter(list);
    fireEvent.mouseMove(list);

    act(() => {
      vi.advanceTimersByTime(6000);
    });
    expect(screen.getByText("Appointment updated")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(3000);
    });
    // Dismissed notices animate out before leaving the DOM.
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.queryByText("Appointment updated")).not.toBeInTheDocument();
  });
});
