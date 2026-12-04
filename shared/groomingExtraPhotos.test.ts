import { describe, expect, it } from "vitest";
import {
  MAX_EXTRA_PHOTOS,
  extraPhotoCardParam,
  extraPhotoIndexFromParam,
  isGroomingReportPhotoKey,
  parseExtraPhotos,
  serializeExtraPhotos,
  validateExtraPhotos,
} from "./groomingExtraPhotos";

const key = (n: number) => `grooming-reports/photos/1796094783000-abc${n}def.jpeg`;

describe("isGroomingReportPhotoKey", () => {
  it("accepts both upload routes' key shapes", () => {
    expect(isGroomingReportPhotoKey("grooming-reports/photos/1796094783000-k3j2h1g0.jpeg")).toBe(true);
    expect(isGroomingReportPhotoKey("grooming-reports/staff/4512/1796094783000-k3j2h1g0.webp")).toBe(true);
  });

  it("rejects keys from other parts of uploaded_images", () => {
    expect(isGroomingReportPhotoKey("retail/products/1-abc.jpeg")).toBe(false);
    expect(isGroomingReportPhotoKey("pets/12/photo.jpeg")).toBe(false);
    expect(isGroomingReportPhotoKey("grooming-reports/../retail/1-abc.jpeg")).toBe(false);
    expect(isGroomingReportPhotoKey("grooming-reports/photos/1-abc.jpeg?x=1")).toBe(false);
    expect(isGroomingReportPhotoKey("")).toBe(false);
    expect(isGroomingReportPhotoKey(42)).toBe(false);
  });
});

describe("validateExtraPhotos", () => {
  it("trims captions and allows an empty one", () => {
    expect(validateExtraPhotos([{ key: key(1), caption: "  Teeth  " }, { key: key(2) }])).toEqual({
      ok: true,
      photos: [{ key: key(1), caption: "Teeth" }, { key: key(2), caption: "" }],
    });
  });

  it("allows six and refuses a seventh", () => {
    const six = Array.from({ length: MAX_EXTRA_PHOTOS }, (_, i) => ({ key: key(i) }));
    expect(validateExtraPhotos(six).ok).toBe(true);
    expect(validateExtraPhotos([...six, { key: key(9) }]).ok).toBe(false);
  });

  it("refuses a caption over 80 characters after trimming, not before", () => {
    expect(validateExtraPhotos([{ key: key(1), caption: `  ${"a".repeat(80)}  ` }]).ok).toBe(true);
    expect(validateExtraPhotos([{ key: key(1), caption: "a".repeat(81) }]).ok).toBe(false);
  });

  it("refuses a key that is not a grooming card upload", () => {
    expect(validateExtraPhotos([{ key: "retail/products/1-abc.jpeg" }]).ok).toBe(false);
  });

  it("refuses the same photo twice", () => {
    expect(validateExtraPhotos([{ key: key(1) }, { key: key(1) }]).ok).toBe(false);
  });
});

describe("serializeExtraPhotos / parseExtraPhotos", () => {
  it("round-trips", () => {
    const photos = [{ key: key(1), caption: "Teeth" }, { key: key(2), caption: "" }];
    expect(parseExtraPhotos(serializeExtraPhotos(photos))).toEqual(photos);
  });

  it("stores null for none", () => {
    expect(serializeExtraPhotos([])).toBeNull();
  });

  it("reads null, empty and garbage as no photos rather than throwing", () => {
    expect(parseExtraPhotos(null)).toEqual([]);
    expect(parseExtraPhotos("")).toEqual([]);
    expect(parseExtraPhotos("{not json")).toEqual([]);
    expect(parseExtraPhotos('{"key":"x"}')).toEqual([]);
  });

  it("drops malformed entries and foreign keys but keeps the good ones", () => {
    const stored = JSON.stringify([
      { key: key(1), caption: "Teeth" },
      { key: "retail/products/1-abc.jpeg", caption: "Not ours" },
      null,
      "string",
      { key: key(2), caption: 7 },
      { key: key(1), caption: "Duplicate" },
    ]);
    expect(parseExtraPhotos(stored)).toEqual([
      { key: key(1), caption: "Teeth" },
      { key: key(2), caption: "" },
    ]);
  });

  it("caps what it reads at six photos and 80-character captions", () => {
    const stored = JSON.stringify(Array.from({ length: 9 }, (_, i) => ({ key: key(i), caption: "x".repeat(100) })));
    const photos = parseExtraPhotos(stored);
    expect(photos).toHaveLength(MAX_EXTRA_PHOTOS);
    expect(photos[0]!.caption).toHaveLength(80);
  });
});

describe("extraPhotoIndexFromParam", () => {
  it("maps extra-N to N for the six slots", () => {
    expect(extraPhotoIndexFromParam("extra-0")).toBe(0);
    expect(extraPhotoIndexFromParam("extra-5")).toBe(5);
    expect(extraPhotoIndexFromParam(extraPhotoCardParam(3))).toBe(3);
  });

  it("ignores anything else", () => {
    expect(extraPhotoIndexFromParam("extra-6")).toBeNull();
    expect(extraPhotoIndexFromParam("extra-10")).toBeNull();
    expect(extraPhotoIndexFromParam("before")).toBeNull();
    expect(extraPhotoIndexFromParam("extra-")).toBeNull();
    expect(extraPhotoIndexFromParam("extra-1x")).toBeNull();
  });
});
