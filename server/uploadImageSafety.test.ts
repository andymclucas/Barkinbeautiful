import { describe, it, expect, vi } from "vitest";
import sharp from "sharp";
import { acceptedImageType, servableImageType, imageServeHeaders, compressForStorage, compressLogoForStorage } from "./uploadRoutes";

// An uploaded SVG ran script on the staff site until 10/12/2026: it was
// stored as sent and served back as image/svg+xml.
const SVG_WITH_SCRIPT = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" onload="alert(document.cookie)"><rect width="10" height="10"/></svg>');
const tinyPng = () => sharp({ create: { width: 4, height: 4, channels: 4, background: { r: 0, g: 128, b: 128, alpha: 1 } } }).png().toBuffer();

describe("acceptedImageType", () => {
  it.each(["image/jpeg", "image/png", "image/webp", "image/gif", "image/png; charset=binary"])("takes %s", (t) => {
    expect(acceptedImageType(t)).toBe(true);
  });
  it.each(["image/svg+xml", "text/html", "image/x-icon", "image/heic", "", undefined])("refuses %s", (t) => {
    expect(acceptedImageType(t as any)).toBe(false);
  });
});

describe("compressForStorage", () => {
  it("refuses an SVG even when it is labelled as a JPEG", async () => {
    await expect(compressForStorage(SVG_WITH_SCRIPT, "image/jpeg")).rejects.toThrow(/not a photo/);
  });

  it("refuses HTML", async () => {
    await expect(compressForStorage(Buffer.from("<html><script>x()</script></html>"), "image/png")).rejects.toThrow(/not a photo/);
  });

  it("re-encodes a small real photo instead of storing the uploader's bytes", async () => {
    const png = await tinyPng();
    const out = await compressForStorage(png, "image/png");
    expect(out.contentType).toBe("image/jpeg");
    expect(out.buffer.equals(png)).toBe(false);
    expect((await sharp(out.buffer).metadata()).format).toBe("jpeg");
  });
});

describe("compressLogoForStorage", () => {
  it("refuses an SVG logo", async () => {
    await expect(compressLogoForStorage(SVG_WITH_SCRIPT, "image/png")).rejects.toThrow(/not a photo/);
  });

  it("keeps a PNG logo as PNG, re-encoded", async () => {
    const out = await compressLogoForStorage(await tinyPng(), "image/png");
    expect(out.contentType).toBe("image/png");
    expect((await sharp(out.buffer).metadata()).format).toBe("png");
  });
});

describe("servableImageType", () => {
  it("serves photo types as themselves", () => {
    expect(servableImageType("image/jpeg")).toBe("image/jpeg");
    expect(servableImageType("image/png")).toBe("image/png");
  });
  it("never serves SVG or HTML as something a browser renders", () => {
    expect(servableImageType("image/svg+xml")).toBe("application/octet-stream");
    expect(servableImageType("text/html")).toBe("application/octet-stream");
    expect(servableImageType(null)).toBe("application/octet-stream");
  });
});

describe("imageServeHeaders", () => {
  const run = (method: string, path: string) => {
    const headers: Record<string, string> = {};
    const next = vi.fn();
    imageServeHeaders({ method, path }, { setHeader: (k: string, v: string) => { headers[k] = v; } }, next);
    expect(next).toHaveBeenCalledOnce();
    return headers;
  };

  it.each(["/api/salon-logo", "/api/client-photo", "/api/staff-photo", "/api/pets/12/photo", "/api/pet-photos/9/image", "/api/card/abc/photo/before", "/manus-storage/x.png"])("protects %s", (path) => {
    const h = run("GET", path);
    expect(h["X-Content-Type-Options"]).toBe("nosniff");
    expect(h["Content-Security-Policy"]).toContain("sandbox");
  });

  it("leaves other routes alone", () => {
    expect(run("GET", "/api/trpc/auth.me")).toEqual({});
    expect(run("POST", "/api/upload/salon-logo")).toEqual({});
  });
});
