import { describe, expect, it } from "vitest";
import { isFrameablePath, securityHeaders } from "./securityHeaders";

function run(path: string, headers: Record<string, string> = {}) {
  const set: Record<string, string> = {};
  const req = { path, protocol: "http", headers } as any;
  const res = { setHeader: (k: string, v: string) => { set[k] = v; } } as any;
  let called = false;
  securityHeaders(req, res, () => { called = true; });
  return { set, called };
}

describe("securityHeaders", () => {
  it("blocks framing, sets nosniff and a referrer policy on app pages", () => {
    const { set, called } = run("/clients/12");
    expect(called).toBe(true);
    expect(set["X-Frame-Options"]).toBe("SAMEORIGIN");
    expect(set["Content-Security-Policy"]).toContain("frame-ancestors 'self'");
    expect(set["X-Content-Type-Options"]).toBe("nosniff");
    expect(set["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
  });

  it("sends HSTS only over https, as Render reports it", () => {
    expect(run("/").set["Strict-Transport-Security"]).toBeUndefined();
    expect(run("/", { "x-forwarded-proto": "https" }).set["Strict-Transport-Security"]).toBe("max-age=31536000");
  });

  it("leaves the public booking and join pages frameable", () => {
    for (const p of ["/book", "/book/preview", "/join"]) {
      const { set } = run(p);
      expect(set["X-Frame-Options"]).toBeUndefined();
      expect(set["Content-Security-Policy"]).not.toContain("frame-ancestors");
    }
    expect(isFrameablePath("/booking-requests")).toBe(false);
    expect(isFrameablePath("/portal/abc")).toBe(false);
  });
});
