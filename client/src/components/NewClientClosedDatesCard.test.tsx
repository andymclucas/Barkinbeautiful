import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const addMutate = vi.fn();
const removeMutate = vi.fn();
let listData: Array<{ date: string; closedTo: "everyone" | "new_clients" }> = [];

vi.mock("@/lib/trpc", () => ({
  trpc: {
    useUtils: () => ({ onlineBookingClosedDates: { list: { invalidate: vi.fn() } } }),
    onlineBookingClosedDates: {
      list: { useQuery: () => ({ data: listData }) },
      add: { useMutation: () => ({ mutate: addMutate, isPending: false }) },
      remove: { useMutation: () => ({ mutate: removeMutate, isPending: false }) },
    },
  },
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/components/DateField", () => ({
  DateField: ({ value, onChange, ...rest }: { value: string; onChange: (v: string) => void; "aria-label"?: string }) => (
    <input aria-label={rest["aria-label"]} value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));

import { NewClientClosedDatesCard, daysBetween } from "./NewClientClosedDatesCard";

beforeEach(() => { addMutate.mockReset(); removeMutate.mockReset(); listData = []; });

describe("days closed to online booking card", () => {
  it("closes a run of days to everyone by default", async () => {
    const u = userEvent.setup();
    render(<NewClientClosedDatesCard />);
    await u.type(screen.getByRole("textbox", { name: "First day to close" }), "2027-01-04");
    await u.type(screen.getByRole("textbox", { name: "Last day to close" }), "2027-01-08");
    await u.click(screen.getByRole("button", { name: /Close 5 days/ }));
    expect(addMutate).toHaveBeenCalledWith({
      dates: ["2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07", "2027-01-08"],
      closedTo: "everyone",
    });
  });

  it("closes one day to new clients only when chosen", async () => {
    const u = userEvent.setup();
    render(<NewClientClosedDatesCard />);
    await u.type(screen.getByRole("textbox", { name: "First day to close" }), "2027-01-04");
    await u.click(screen.getByRole("radio", { name: "New clients only" }));
    await u.click(screen.getByRole("button", { name: /Close day/ }));
    expect(addMutate).toHaveBeenCalledWith({ dates: ["2027-01-04"], closedTo: "new_clients" });
  });

  it("lists each closed day with who it is closed to, and reopens one", async () => {
    listData = [{ date: "2027-01-05", closedTo: "everyone" }, { date: "2027-01-06", closedTo: "new_clients" }];
    const u = userEvent.setup();
    render(<NewClientClosedDatesCard />);
    const chips = screen.getAllByTestId("closed-day");
    expect(chips[0]).toHaveTextContent("everyone");
    expect(chips[1]).toHaveTextContent("new clients");
    await u.click(screen.getAllByRole("button", { name: /^Reopen/ })[0]);
    expect(removeMutate).toHaveBeenCalledWith({ dates: ["2027-01-05"] });
  });
});

describe("daysBetween", () => {
  it("covers both ends, across a month", () => {
    expect(daysBetween("2027-01-30", "2027-02-02")).toEqual(["2027-01-30", "2027-01-31", "2027-02-01", "2027-02-02"]);
  });
  it("is empty when reversed or missing", () => {
    expect(daysBetween("2027-02-02", "2027-01-30")).toEqual([]);
    expect(daysBetween("", "2027-01-30")).toEqual([]);
  });
});
