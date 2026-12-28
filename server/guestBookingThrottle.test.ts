import { describe, expect, it } from "vitest";
import { createGuestBookingThrottle } from "./guestBookingThrottle";

const clock = () => { let t = 5_000_000; return { now: () => t, advance: (ms: number) => { t += ms; } }; };
const req = (over: Partial<{ tenantId: number; ip: string; email: string; phone: string }> = {}) =>
  ({ tenantId: 1, ip: "203.0.113.9", email: "family@example.com", phone: "0412 345 678", ...over });

describe("guest booking throttle", () => {
  it("lets a family book four dogs back to back", () => {
    const t = createGuestBookingThrottle(clock().now);
    for (let i = 0; i < 4; i++) expect(t.take(req())).toBe(true);
  });

  it("stops one email being sent booking after booking", () => {
    const t = createGuestBookingThrottle(clock().now);
    for (let i = 0; i < 6; i++) expect(t.take(req({ ip: `198.51.100.${i}`, phone: `04000000${i}0` }))).toBe(true);
    // Same victim, a fresh address and phone: still refused.
    expect(t.take(req({ ip: "192.0.2.1", phone: "0499999999", email: "FAMILY@example.com " }))).toBe(false);
  });

  it("treats the same phone written two ways as one number", () => {
    const t = createGuestBookingThrottle(clock().now);
    for (let i = 0; i < 6; i++) expect(t.take(req({ ip: `198.51.100.${i}`, email: `a${i}@x.com`, phone: "0412 345 678" }))).toBe(true);
    expect(t.take(req({ ip: "192.0.2.1", email: "b@x.com", phone: "+61412345678" }))).toBe(false);
  });

  it("caps one sender across many emails", () => {
    const t = createGuestBookingThrottle(clock().now);
    for (let i = 0; i < 10; i++) expect(t.take(req({ email: `v${i}@x.com`, phone: `04100000${i}0` }))).toBe(true);
    expect(t.take(req({ email: "another@x.com", phone: "0477777777" }))).toBe(false);
  });

  it("caps a flood spread across addresses, per salon only", () => {
    const t = createGuestBookingThrottle(clock().now);
    for (let i = 0; i < 40; i++) expect(t.take(req({ ip: `10.0.${i}.1`, email: `f${i}@x.com`, phone: `04200${String(i).padStart(5, "0")}` }))).toBe(true);
    expect(t.take(req({ ip: "10.9.9.9", email: "late@x.com", phone: "0433333333" }))).toBe(false);
    // Another salon is unaffected.
    expect(t.take(req({ tenantId: 2, ip: "10.9.9.9", email: "late@x.com", phone: "0433333333" }))).toBe(true);
  });

  it("opens again after an hour", () => {
    const c = clock();
    const t = createGuestBookingThrottle(c.now);
    for (let i = 0; i < 6; i++) t.take(req({ ip: `198.51.100.${i}`, phone: `04000000${i}0` }));
    expect(t.take(req({ ip: "192.0.2.1", phone: "0499999999" }))).toBe(false);
    c.advance(60 * 60 * 1000 + 1);
    expect(t.take(req({ ip: "192.0.2.1", phone: "0499999999" }))).toBe(true);
  });
});
