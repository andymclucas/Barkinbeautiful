import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ClientBookingsCalendar } from "./ClientBookingsCalendar";

// 9:00am Brisbane = 23:00 UTC the day before.
const bookings = [
  { id: 1, scheduledStart: "2026-12-16T23:00:00.000Z", petName: "Luna" },
  { id: 2, scheduledStart: "2027-01-13T23:00:00.000Z", petName: "Luna" },
];

const dayButton = (day: number) =>
  screen
    .getAllByRole("button")
    .find(b => b.textContent === String(day) && !b.closest("[data-outside]"))!;

describe("ClientBookingsCalendar", () => {
  it("opens on the month of the first booking and counts it", () => {
    render(
      <ClientBookingsCalendar
        bookings={bookings}
        selectedDayKey={null}
        onSelectDay={() => {}}
        todayKey="2026-12-09"
      />
    );
    expect(screen.getByText("December 2026")).toBeInTheDocument();
    expect(screen.getByText("1 booking in December")).toBeInTheDocument();
  });

  it("marks the booked day by the salon's date, not UTC's", () => {
    render(
      <ClientBookingsCalendar
        bookings={bookings}
        selectedDayKey={null}
        onSelectDay={() => {}}
        todayKey="2026-12-09"
      />
    );
    expect(dayButton(17).closest("td")!.className).toContain("bg-primary/15");
    expect(dayButton(16).closest("td")!.className).not.toContain(
      "bg-primary/15"
    );
  });

  it("narrows to a booked day, and ignores an empty one", () => {
    const onSelectDay = vi.fn();
    render(
      <ClientBookingsCalendar
        bookings={bookings}
        selectedDayKey={null}
        onSelectDay={onSelectDay}
        todayKey="2026-12-09"
      />
    );
    fireEvent.click(dayButton(17));
    expect(onSelectDay).toHaveBeenLastCalledWith("2026-12-17");
    fireEvent.click(dayButton(18));
    expect(onSelectDay).toHaveBeenLastCalledWith(null);
  });

  it("clears the day with Show all", () => {
    const onSelectDay = vi.fn();
    render(
      <ClientBookingsCalendar
        bookings={bookings}
        selectedDayKey="2026-12-17"
        onSelectDay={onSelectDay}
        todayKey="2026-12-09"
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Show all" }));
    expect(onSelectDay).toHaveBeenCalledWith(null);
  });
});
