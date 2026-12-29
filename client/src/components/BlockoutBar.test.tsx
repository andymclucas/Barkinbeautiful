import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { BlockoutBar } from "./BlockoutBar";

const partial = {
  isFullDay: false,
  startTime: "15:00",
  endTime: "17:00",
  reason: "Dr appointment",
};

describe("BlockoutBar", () => {
  it("leads the bar with the reason", () => {
    render(
      <BlockoutBar blockout={partial} onEdit={vi.fn()} onRemove={vi.fn()} />
    );
    expect(
      screen.getByText("Dr appointment · 15:00–17:00")
    ).toBeInTheDocument();
  });

  it("a tap says what it is blocked for, without opening the editor", () => {
    const onEdit = vi.fn();
    render(
      <BlockoutBar
        blockout={partial}
        staffName="Megs"
        onEdit={onEdit}
        onRemove={vi.fn()}
      />
    );
    fireEvent.click(screen.getByText("Dr appointment · 15:00–17:00"));
    expect(screen.getByText("Dr appointment")).toBeInTheDocument();
    expect(screen.getByText("3:00 pm – 5:00 pm")).toBeInTheDocument();
    expect(screen.getByText("Blocked out · Megs")).toBeInTheDocument();
    expect(onEdit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Edit/ }));
    expect(onEdit).toHaveBeenCalledTimes(1);
  });

  it("says so when no reason was given", () => {
    render(
      <BlockoutBar
        blockout={{ ...partial, reason: null }}
        onEdit={vi.fn()}
        onRemove={vi.fn()}
      />
    );
    fireEvent.click(screen.getByText("15:00–17:00 Blocked"));
    expect(screen.getByText("No reason given")).toBeInTheDocument();
  });
});
