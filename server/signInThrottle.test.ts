import { describe, expect, it } from "vitest";
import bcrypt from "bcryptjs";
import {
  DUMMY_BCRYPT_HASH,
  SlidingWindowLimiter,
  createResetRequestThrottle,
  createSignInThrottle,
  throttleIp,
} from "./signInThrottle";

const clock = () => {
  let t = 1_000_000;
  const now = () => t;
  return { now, advance: (ms: number) => { t += ms; } };
};

describe("SlidingWindowLimiter", () => {
  it("refuses at the limit and forgets once the window has passed", () => {
    const c = clock();
    const l = new SlidingWindowLimiter(2, 1000, c.now);
    l.record("k"); l.record("k");
    expect(l.allowed("k")).toBe(false);
    c.advance(1001);
    expect(l.allowed("k")).toBe(true);
  });
});

describe("sign-in throttle", () => {
  it("stops one address guessing one account after ten failures", () => {
    const t = createSignInThrottle(clock().now);
    for (let i = 0; i < 10; i++) t.failed("1.1.1.1", "lauren@x");
    expect(t.allowed("1.1.1.1", "lauren@x")).toBe(false);
    // A different person at a different address is not locked out by it.
    expect(t.allowed("2.2.2.2", "lauren@x")).toBe(true);
  });

  it("caps an account attacked from many addresses", () => {
    const t = createSignInThrottle(clock().now);
    for (let i = 0; i < 50; i++) t.failed(`10.0.0.${i}`, "lauren@x");
    expect(t.allowed("9.9.9.9", "lauren@x")).toBe(false);
  });

  it("does not count a correct password, and clears that address's failures", () => {
    const t = createSignInThrottle(clock().now);
    for (let i = 0; i < 9; i++) t.failed("1.1.1.1", "a@x");
    t.succeeded("1.1.1.1", "a@x");
    for (let i = 0; i < 9; i++) t.failed("1.1.1.1", "a@x");
    expect(t.allowed("1.1.1.1", "a@x")).toBe(true);
  });

  it("lets them try again after fifteen minutes", () => {
    const c = clock();
    const t = createSignInThrottle(c.now);
    for (let i = 0; i < 10; i++) t.failed("1.1.1.1", "a@x");
    c.advance(15 * 60 * 1000 + 1);
    expect(t.allowed("1.1.1.1", "a@x")).toBe(true);
  });
});

describe("reset request throttle", () => {
  it("sends at most three reset emails an hour to one address", () => {
    const t = createResetRequestThrottle(clock().now);
    expect([1, 2, 3, 4].map(() => t.take("1.1.1.1", "a@x"))).toEqual([true, true, true, false]);
  });

  it("caps one sender across many addresses", () => {
    const t = createResetRequestThrottle(clock().now);
    for (let i = 0; i < 20; i++) expect(t.take("1.1.1.1", `u${i}@x`)).toBe(true);
    expect(t.take("1.1.1.1", "another@x")).toBe(false);
  });
});

describe("throttleIp", () => {
  const req = (xff?: string | string[], remote = "10.9.9.9") => ({ headers: xff === undefined ? {} : { "x-forwarded-for": xff }, socket: { remoteAddress: remote } }) as any;

  it("takes the address Render appended, not one the client wrote", () => {
    expect(throttleIp(req("6.6.6.6, 203.0.113.7"))).toBe("203.0.113.7");
  });

  it("falls back to the socket", () => {
    expect(throttleIp(req())).toBe("10.9.9.9");
  });
});

describe("DUMMY_BCRYPT_HASH", () => {
  it("is a real cost-12 hash, so comparing against it costs what a real one does", () => {
    expect(bcrypt.getRounds(DUMMY_BCRYPT_HASH)).toBe(12);
    expect(bcrypt.compareSync("anything", DUMMY_BCRYPT_HASH)).toBe(false);
  });
});
