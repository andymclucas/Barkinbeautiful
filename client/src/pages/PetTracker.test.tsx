import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";

const g = globalThis as any;
vi.mock("@/lib/trpc", () => ({
  trpc: { tracker: { getByToken: { useQuery: () => ({ data: g.__tracker, isLoading: false, error: null }) } } },
}));
vi.mock("wouter", () => ({ useParams: () => ({ token: "t" }) }));
vi.mock("@/lib/timezone", () => ({ getActiveTimeZone: () => "Australia/Brisbane" }));

import PetTracker from "./PetTracker";

const base = {
  workflowState: "grooming",
  scheduledStart: "2026-12-01T00:00:00Z",
  estimatedPickupAt: null,
  groomingStartedAt: null as number | null,
  stageStartedAt: null as number | null,
  serviceType: "classic_groom",
  petName: "Link",
  petBreed: "Mastiff X",
  clientFirstName: "Andy",
  staffName: "Ash",
  tenantName: "Barkin Beautiful",
  tenantPhone: null,
};

describe("PetTracker ready estimate (ticket 0115)", () => {
  const now = new Date("2026-12-01T01:00:00Z"); // 11:00am Brisbane
  beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(now); });
  afterEach(() => vi.useRealTimers());

  it("shows about 45 minutes to go once grooming starts", () => {
    g.__tracker = { ...base, groomingStartedAt: now.getTime() - 10 * 60000 };
    render(<PetTracker />);
    expect(screen.getByTestId("ready-estimate")).toHaveTextContent("Ready in about 35 minutes (around 11:35 am)");
  });

  it("promises no time while the dog is still in the bath", () => {
    g.__tracker = { ...base, workflowState: "bathing", stageStartedAt: now.getTime() };
    render(<PetTracker />);
    expect(screen.queryByTestId("ready-estimate")).not.toBeInTheDocument();
  });

  it("keeps a pickup time the salon typed in", () => {
    g.__tracker = { ...base, workflowState: "bathing", estimatedPickupAt: "2026-12-01T03:30:00Z" };
    render(<PetTracker />);
    expect(screen.getByTestId("ready-estimate")).toHaveTextContent("Est. pickup: 1:30 pm");
  });
});
