import { describe, expect, it } from "vitest";
import { bookingsWithinBuffer, bufferedSearchWindow, CLIENT_BOOKING_BUFFER_MINUTES, isClearOfBookings } from "./clientBookingBuffer";

// Brisbane is UTC+10 with no daylight saving, so 10:00 Brisbane is 00:00 UTC.
const at = (h: number, m = 0) => new Date(Date.UTC(2026, 11, 2, h - 10, m));
const booking = (sh: number, sm: number, eh: number, em: number) => ({ scheduledStart: at(sh, sm), scheduledEnd: at(eh, em) });

describe("client booking spacing", () => {
  it("is thirty minutes", () => {
    expect(CLIENT_BOOKING_BUFFER_MINUTES).toBe(30);
  });

  it("refuses a drop-off at the same time as another", () => {
    expect(isClearOfBookings([booking(9, 0, 10, 0)], at(9))).toBe(false);
  });

  it("refuses a drop-off less than thirty minutes either side of another", () => {
    expect(isClearOfBookings([booking(9, 0, 10, 0)], at(9, 29))).toBe(false);
    expect(isClearOfBookings([booking(9, 0, 10, 0)], at(8, 31))).toBe(false);
  });

  it("allows a drop-off exactly thirty minutes from another", () => {
    expect(isClearOfBookings([booking(9, 0, 10, 0)], at(9, 30))).toBe(true);
    expect(isClearOfBookings([booking(9, 0, 10, 0)], at(8, 30))).toBe(true);
  });

  // Ticket 0147: the old rule kept the whole groom clear, so a dog still
  // being groomed blocked every later drop-off and the diary read full.
  it("allows a drop-off while an earlier dog is still being groomed", () => {
    expect(isClearOfBookings([booking(8, 0, 10, 0)], at(9))).toBe(true);
  });

  it("finds a time between hourly drop-offs on a busy column", () => {
    const column = [booking(8, 0, 9, 0), booking(9, 0, 10, 0), booking(11, 30, 12, 30), booking(12, 30, 14, 0)];
    expect(isClearOfBookings(column, at(11, 30))).toBe(false);
    expect(isClearOfBookings(column, at(11, 15))).toBe(false);
    expect(isClearOfBookings(column, at(10, 30))).toBe(true);
  });

  it("names the drop-offs that are in the way", () => {
    const early = booking(8, 0, 9, 0);
    const close = booking(10, 15, 11, 0);
    expect(bookingsWithinBuffer([early, close], at(10))).toEqual([close]);
  });

  it("searches thirty minutes either side of the drop-off", () => {
    const { from, to } = bufferedSearchWindow(at(10));
    expect(from).toEqual(at(9, 30));
    expect(to).toEqual(at(10, 30));
  });
});
