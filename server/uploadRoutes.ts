import { canReadProblemReports } from "@shared/issueReports";
import { identifyPortalClient } from "./portalClientIdentity";
import { portalMayShowPetPhoto } from "@shared/portalPetPhoto";
import { Router } from "express";
import { sdk } from "./_core/sdk";
import { getDb } from "./db";
import { appointments, staff, pets, petPhotos, uploadedImages, groomingReports, clientPhotoRequests, clientPhotos } from "../drizzle/schema";
import { and, desc, eq, inArray, or, sql } from "drizzle-orm";
import { isPublicStaffPhoto, staffPhotoUrlVariants } from "@shared/staffPhotoAccess";
import { hashClientPhotoToken, photoRequestState } from "@shared/clientPhotoRequest";
import { choosePetPhoto } from "@shared/petProfilePhoto";
import { getPetThumb, setPetThumb, forgetPetThumb } from "./petThumbCache";
import { requireApprovedStaffTenant } from "./staffAccess";
import { callerCanReachTenant } from "./tenantReach";
import sharp from "sharp";
import { canAdministerStaff } from "@shared/staffAdministrators";
import { ISSUE_IMAGE_KEY_PREFIX, isIssueImageKey } from "@shared/issueReports";
import { registerIssueVideoRoutes } from "./issueVideo";

/*
 * What an upload may be, and how it is served back (10/12/2026).
 *
 * Every upload route used to accept anything labelled image/*, and stored
 * files under 400 KB as the uploader sent them. An SVG is image/svg+xml
 * and can carry script, and the public logo route served it from the staff
 * site, so one link opened by an owner ran that script with their login.
 *
 * Now: only real photo formats are accepted, the bytes are checked by
 * decoding them (the label is the uploader's word, the decoder is not),
 * EVERY upload is re-encoded so nothing the uploader wrote survives byte for
 * byte, and every image is served with nosniff and a sandboxing CSP, so
 * even an oddity already stored cannot run as a page on this origin.
 */
// No HEIC: this build of sharp cannot decode it, so it could only ever be
// refused after upload. iPhones in Safari convert to JPEG when a photo is picked.
const UPLOAD_IMAGE_TYPES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif"]);
const RASTER_FORMATS = new Set(["jpeg", "png", "webp", "gif", "heif"]);
const SERVABLE_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

class NotAPhotoError extends Error {
  constructor() { super("That file is not a photo. Please choose a JPEG, PNG, WebP or GIF image."); }
}

/** The uploader's declared type, if it is one we take. */
export function acceptedImageType(contentType: string | string[] | undefined): boolean {
  const type = String(Array.isArray(contentType) ? contentType[0] : contentType ?? "").split(";")[0].trim().toLowerCase();
  return UPLOAD_IMAGE_TYPES.has(type);
}

/** Decode the bytes and refuse anything that is not a raster photo, SVG above all. */
async function assertRasterImage(buffer: Buffer): Promise<void> {
  let format: string | undefined;
  try { format = (await sharp(buffer, { failOn: "none" }).metadata()).format; } catch { format = undefined; }
  if (!format || !RASTER_FORMATS.has(format)) throw new NotAPhotoError();
}

/** The type an image is served as. Anything unexpected goes out as a download, never as a page. */
export function servableImageType(stored: string | null | undefined): string {
  const type = String(stored ?? "").split(";")[0].trim().toLowerCase();
  return SERVABLE_IMAGE_TYPES.has(type) ? type : "application/octet-stream";
}

const IMAGE_SERVE_PATH = /^\/(api\/(style-note-photo|retail-product-photo|grooming-report-photo|staff-photo|salon-logo|client-photo|issue-report-image|pet-photos\/\d+\/image|pets\/\d+\/photo|portal\/pets\/\d+\/photo|card\/[^/]+\/photo\/[^/]+)|manus-storage\/)/;

/** nosniff and a sandboxing CSP on every image this server hands out. */
export function imageServeHeaders(req: { method: string; path: string }, res: { setHeader(name: string, value: string): unknown }, next: () => void) {
  if (req.method === "GET" && IMAGE_SERVE_PATH.test(req.path)) {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Security-Policy", "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox");
  }
  next();
}

// TiDB rejects a single row/entry over ~6 MB (a TiKV-level limit, not
// something we can raise). A base64-encoded image is ~33% larger than its
// raw bytes, so storing an uncompressed high-resolution phone photo (often
// several MB already) blows straight through that. Resize and recompress
// every image before it's stored in uploaded_images or pet_photos, so the
// stored row always stays safely under the limit regardless of what the
// original upload looked like.
export async function compressForStorage(buffer: Buffer, contentType: string): Promise<{ buffer: Buffer; contentType: string }> {
  // Every upload is decoded and re-encoded, small ones too: storing the
  // uploader's own bytes is how an SVG with script in it got through.
  await assertRasterImage(buffer);
  try {
    let quality = 82;
    let maxDimension = 2000;
    for (let attempt = 0; attempt < 5; attempt++) {
      const out = await sharp(buffer, { failOn: "none" })
        .rotate() // apply EXIF orientation before dropping it, so photos don't end up sideways
        .resize({ width: maxDimension, height: maxDimension, fit: "inside", withoutEnlargement: true })
        .jpeg({ quality, mozjpeg: true })
        .toBuffer();
      // Target well under the ~6 MB TiKV entry limit once base64-encoded
      // (base64 adds ~33%), leaving headroom for the rest of the row.
      if (out.length < 3.5 * 1024 * 1024) return { buffer: out, contentType: "image/jpeg" };
      quality -= 15;
      maxDimension = Math.round(maxDimension * 0.75);
    }
    // Last resort after repeated attempts: whatever the final pass produced.
    const out = await sharp(buffer, { failOn: "none" }).rotate().resize({ width: 1200, height: 1200, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 50, mozjpeg: true }).toBuffer();
    return { buffer: out, contentType: "image/jpeg" };
  } catch (err) {
    // Never fall back to the original bytes: they are exactly what this
    // function exists to keep out of storage.
    console.error("[compressForStorage] could not re-encode upload:", err);
    throw new NotAPhotoError();
  }
}

// Logo-specific variant: preserves PNG (and its transparency) rather than
// always converting to JPEG, since a branding logo is very often a PNG with
// a transparent background that would otherwise get a black/white fill.
export async function compressLogoForStorage(buffer: Buffer, contentType: string): Promise<{ buffer: Buffer; contentType: string }> {
  await assertRasterImage(buffer);
  // PNG and WebP logos are often transparent; both are kept as PNG so the
  // background does not turn black.
  const isPng = contentType.includes("png") || contentType.includes("webp");
  try {
    let maxDimension = 1600;
    for (let attempt = 0; attempt < 4; attempt++) {
      const pipeline = sharp(buffer, { failOn: "none" }).resize({ width: maxDimension, height: maxDimension, fit: "inside", withoutEnlargement: true });
      const out = isPng ? await pipeline.png({ compressionLevel: 9 }).toBuffer() : await pipeline.jpeg({ quality: 85, mozjpeg: true }).toBuffer();
      if (out.length < 3.5 * 1024 * 1024) return { buffer: out, contentType: isPng ? "image/png" : "image/jpeg" };
      maxDimension = Math.round(maxDimension * 0.75);
    }
    throw new Error("Logo is too large even after resizing");
  } catch (err) {
    console.error("[compressLogoForStorage] could not re-encode logo:", err);
    throw new NotAPhotoError();
  }
}

/**
 * Screenshots and photos attached to a staff problem report
 * (shared/issueReports.ts). Any signed-in staff login may upload — the
 * report is open to all of them — but only the salon owners
 * (canAdministerStaff) may look at one: a screenshot can show a client's
 * details from any screen in the app.
 */
function registerIssueReportImageRoutes(app: Router) {
  /*
   * Hardened after review (11/11/2026). The sender may be any staff login
   * and the viewer is always an owner, so an upload is untrusted input that
   * ends up opened on the owners' screens:
   *  - only real raster image types are accepted, and EVERY upload is
   *    decoded and re-encoded to JPEG by sharp — an SVG or HTML file
   *    labelled image/* never survives to be served back;
   *  - the image is served with nosniff and a sandboxing CSP, so even a
   *    stored oddity cannot run as a page on this origin;
   *  - uploads are capped per person per hour, because the bytes live in
   *    the same database as the bookings.
   */
  const ALLOWED = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif", "image/heic", "image/heif"]);
  const PER_HOUR = 40;
  const recent = new Map<number, number[]>();
  const underLimit = (userId: number) => {
    const now = Date.now();
    const kept = (recent.get(userId) ?? []).filter((t) => now - t < 3_600_000);
    if (kept.length >= PER_HOUR) { recent.set(userId, kept); return false; }
    kept.push(now);
    recent.set(userId, kept);
    return true;
  };

  app.post("/api/upload/issue-report-image", async (req, res) => {
    try {
      let user;
      try { user = await sdk.authenticateRequest(req as any); } catch { user = null; }
      if (!user) { res.status(401).json({ error: "Unauthorized" }); return; }
      const db = await getDb();
      if (!db) { res.status(503).json({ error: "Database unavailable" }); return; }
      try { await requireApprovedStaffTenant(db, user as any); } catch (e: any) {
        res.status(403).json({ error: e?.message ?? "Not allowed" }); return;
      }
      const contentType = String(req.headers["content-type"] ?? "").split(";")[0].trim().toLowerCase();
      if (!ALLOWED.has(contentType)) { res.status(400).json({ error: "Attach a photo or screenshot (JPEG, PNG, WebP, GIF or HEIC)." }); return; }
      const buffer = req.body;
      if (!Buffer.isBuffer(buffer) || buffer.length === 0) { res.status(400).json({ error: "Empty file" }); return; }
      if (buffer.length > 15 * 1024 * 1024) { res.status(413).json({ error: "File too large (max 15 MB)" }); return; }
      if (!underLimit(user.id)) { res.status(429).json({ error: "Too many uploads in the last hour. Try again later." }); return; }

      let jpeg: Buffer;
      try {
        // Decide by what the bytes ARE, not what the header claims: an SVG
        // labelled image/png is refused rather than rendered.
        const { format } = await sharp(buffer, { failOn: "error" }).metadata();
        if (!format || !["jpeg", "png", "webp", "gif", "heif"].includes(format)) throw new Error("not a raster image");
        jpeg = await sharp(buffer, { failOn: "error" })
          .rotate()
          .resize({ width: 2000, height: 2000, fit: "inside", withoutEnlargement: true })
          .jpeg({ quality: 80, mozjpeg: true })
          .toBuffer();
        if (jpeg.length > 3.5 * 1024 * 1024) {
          jpeg = await sharp(jpeg).resize({ width: 1400, height: 1400, fit: "inside" }).jpeg({ quality: 60, mozjpeg: true }).toBuffer();
        }
      } catch {
        res.status(400).json({ error: "That file couldn't be read as an image. Try a screenshot instead." });
        return;
      }

      const key = `${ISSUE_IMAGE_KEY_PREFIX}${Date.now()}-${Math.random().toString(36).slice(2, 10)}.jpg`;
      await db.insert(uploadedImages).values({
        storageKey: key,
        photoData: jpeg.toString("base64"),
        photoContentType: "image/jpeg",
      });
      res.json({ key });
    } catch (err: any) {
      console.error("[upload/issue-report-image]", err);
      res.status(500).json({ error: "Upload failed" });
    }
  });

  app.get("/api/issue-report-image", async (req, res) => {
    try {
      let user;
      try { user = await sdk.authenticateRequest(req as any); } catch { user = null; }
      if (!user) { res.status(401).end(); return; }
      if (!canReadProblemReports(user)) { res.status(403).end(); return; }
      const key = String(req.query.key ?? "");
      if (!isIssueImageKey(key)) { res.status(400).end(); return; }
      const db = await getDb();
      if (!db) { res.status(503).end(); return; }
      const [row] = await db.select({ photoData: uploadedImages.photoData })
        .from(uploadedImages).where(eq(uploadedImages.storageKey, key)).limit(1);
      if (!row) { res.status(404).end(); return; }
      // Always served as a JPEG (every upload is re-encoded to one), never
      // as whatever type was stored, and never as something that can run.
      res.setHeader("Content-Type", "image/jpeg");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Content-Security-Policy", "sandbox; default-src 'none'; img-src 'self'");
      res.setHeader("Content-Disposition", "inline");
      res.setHeader("Cache-Control", "private, max-age=86400");
      res.send(Buffer.from(row.photoData, "base64"));
    } catch (err) {
      console.error("[issue-report-image]", err);
      res.status(500).end();
    }
  });
}

export function registerUploadRoutes(app: Router) {
  registerIssueReportImageRoutes(app);
  registerIssueVideoRoutes(app);
  // POST /api/upload/style-note-photo
  // Accepts raw image bytes with Content-Type header, returns { url, key }
  app.post(
    "/api/upload/style-note-photo",
    async (req, res) => {
      try {
        // Auth check via session cookie (sdk parses cookies from raw header)
        let user;
        try {
          user = await sdk.authenticateRequest(req as any);
        } catch {
          user = null;
        }
        if (!user) {
          res.status(401).json({ error: "Unauthorized" });
          return;
        }

        const contentType = req.headers["content-type"] ?? "image/jpeg";
        if (!acceptedImageType(contentType)) {
          res.status(400).json({ error: "Only image uploads are allowed" });
          return;
        }

        // Body is raw bytes (express.raw middleware applied below)
        const buffer: Buffer = req.body;
        if (!buffer || buffer.length === 0) {
          res.status(400).json({ error: "Empty file" });
          return;
        }
        if (buffer.length > 10 * 1024 * 1024) {
          res.status(413).json({ error: "File too large (max 10 MB)" });
          return;
        }

        const db = await getDb();
        if (!db) { res.status(503).json({ error: "Database unavailable" }); return; }
        const compressed = await compressForStorage(buffer, String(contentType));
        const ext = compressed.contentType.split("/")[1]?.split(";")[0] ?? "jpg";
        const key = `style-notes/photos/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`;
        await db.insert(uploadedImages).values({
          storageKey: key,
          photoData: compressed.buffer.toString("base64"),
          photoContentType: compressed.contentType,
        });

        res.json({ url: `/api/style-note-photo?key=${encodeURIComponent(key)}`, key });
      } catch (err: any) {
        console.error("[upload/style-note-photo]", err);
        res.status(err instanceof NotAPhotoError ? 400 : 500).json({ error: err.message ?? "Upload failed" });
      }
    }
  );

  // Serves a style-note image stored in uploaded_images by its key.
  app.get("/api/style-note-photo", async (req, res) => {
    try {
      let user;
      try { user = await sdk.authenticateRequest(req as any); } catch { user = null; }
      if (!user) { res.status(401).json({ error: "Unauthorized" }); return; }
      const key = typeof req.query.key === "string" ? req.query.key : "";
      if (!key.startsWith("style-notes/")) { res.status(400).json({ error: "Invalid photo" }); return; }
      const db = await getDb();
      if (!db) { res.status(503).json({ error: "Database unavailable" }); return; }
      const [image] = await db.select({ photoData: uploadedImages.photoData, photoContentType: uploadedImages.photoContentType })
        .from(uploadedImages).where(eq(uploadedImages.storageKey, key)).limit(1);
      if (!image) { res.status(404).json({ error: "Photo unavailable" }); return; }
      res.set({ "Content-Type": servableImageType(image.photoContentType), "Cache-Control": "private, max-age=86400" });
      res.send(Buffer.from(image.photoData, "base64"));
    } catch (err: any) {
      console.error("[style-note-photo]", err);
      res.status(404).json({ error: "Photo unavailable" });
    }
  });

  /*
   * Retail product photos.
   *
   * Andy, 05/11/2026: "Full customisation for the products needs to be
   * built in - with images able to be added/deleted/edited."
   *
   * MoeGo had a photo on 1 of its 72 products and a default cat-food
   * icon on the other 71, so there was nothing to migrate — the point
   * is being able to put a picture on a thing the salon sells.
   *
   * Same shape as the style-note and grooming-report routes above:
   * base64 in uploaded_images, compressed first, served back by key.
   * No S3 credentials needed, and deleting a photo is clearing the
   * product's image_url rather than chasing a file.
   */
  app.post(
    "/api/upload/retail-product-photo",
    async (req, res) => {
      try {
        let user;
        try { user = await sdk.authenticateRequest(req as any); } catch { user = null; }
        if (!user) { res.status(401).json({ error: "Unauthorized" }); return; }
        const contentType = req.headers["content-type"] ?? "image/jpeg";
        if (!acceptedImageType(contentType)) { res.status(400).json({ error: "Only image uploads are allowed" }); return; }
        const buffer: Buffer = req.body;
        if (!buffer || buffer.length === 0) { res.status(400).json({ error: "Empty file" }); return; }
        if (buffer.length > 10 * 1024 * 1024) { res.status(413).json({ error: "Photo must be 10 MB or smaller" }); return; }

        const db = await getDb();
        if (!db) { res.status(503).json({ error: "Database unavailable" }); return; }
        const compressed = await compressForStorage(buffer, String(contentType));
        const ext = (compressed.contentType.split("/")[1] ?? "jpg").replace("jpeg", "jpg");
        const key = `retail/products/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`;
        await db.insert(uploadedImages).values({
          storageKey: key,
          photoData: compressed.buffer.toString("base64"),
          photoContentType: compressed.contentType,
        });
        res.json({ url: `/api/retail-product-photo?key=${encodeURIComponent(key)}`, key });
      } catch (err: any) {
        console.error("[upload/retail-product-photo]", err);
        res.status(err instanceof NotAPhotoError ? 400 : 500).json({ error: err.message ?? "Upload failed" });
      }
    }
  );

  app.get("/api/retail-product-photo", async (req, res) => {
    try {
      let user;
      try { user = await sdk.authenticateRequest(req as any); } catch { user = null; }
      if (!user) { res.status(401).json({ error: "Unauthorized" }); return; }
      const key = String(req.query.key ?? "");
      /* The prefix check is the authorisation: a key is a path into one
         shared blob table, so without it this route would serve any
         image in the system to anyone signed in. */
      if (!key.startsWith("retail/")) { res.status(400).json({ error: "Invalid photo" }); return; }
      const db = await getDb();
      if (!db) { res.status(503).json({ error: "Database unavailable" }); return; }
      const [image] = await db.select({ photoData: uploadedImages.photoData, photoContentType: uploadedImages.photoContentType })
        .from(uploadedImages).where(eq(uploadedImages.storageKey, key)).limit(1);
      if (!image?.photoData) { res.status(404).json({ error: "No photo" }); return; }
      res.set({ "Content-Type": servableImageType(image.photoContentType), "Cache-Control": "private, max-age=86400" });
      res.send(Buffer.from(image.photoData, "base64"));
    } catch (err: any) {
      console.error("[retail-product-photo]", err);
      res.status(500).json({ error: err.message ?? "Failed to load photo" });
    }
  });

  // POST /api/upload/grooming-report-photo
  // Stores directly in the database (uploaded_images) rather than external
  // Forge storage, which isn't configured in this environment. Keeps the
  // same {url, key} response shape and GET /api/grooming-report-photo?key=
  // serving pattern the client already expects.
  app.post(
    "/api/upload/grooming-report-photo",
    async (req, res) => {
      try {
        let user;
        try { user = await sdk.authenticateRequest(req as any); } catch { user = null; }
        if (!user) { res.status(401).json({ error: "Unauthorized" }); return; }
        const contentType = req.headers["content-type"] ?? "image/jpeg";
        if (!acceptedImageType(contentType)) { res.status(400).json({ error: "Only image uploads are allowed" }); return; }
        const buffer: Buffer = req.body;
        if (!buffer || buffer.length === 0) { res.status(400).json({ error: "Empty file" }); return; }
        if (buffer.length > 20 * 1024 * 1024) { res.status(413).json({ error: "File too large (max 20 MB)" }); return; }
        const db = await getDb();
        if (!db) { res.status(503).json({ error: "Database unavailable" }); return; }
        const compressed = await compressForStorage(buffer, String(contentType));
        const ext = compressed.contentType.split("/")[1]?.split(";")[0] ?? "jpg";
        const key = `grooming-reports/photos/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`;
        await db.insert(uploadedImages).values({
          storageKey: key,
          photoData: compressed.buffer.toString("base64"),
          photoContentType: compressed.contentType,
        });
        res.json({ url: `/api/grooming-report-photo?key=${encodeURIComponent(key)}`, key });
      } catch (err: any) {
        console.error("[upload/grooming-report-photo]", err);
        res.status(err instanceof NotAPhotoError ? 400 : 500).json({ error: err.message ?? "Upload failed" });
      }
    }
  );

  // Serves a grooming-card image stored in uploaded_images by its key.
  app.get("/api/grooming-report-photo", async (req, res) => {
    try {
      let user;
      try { user = await sdk.authenticateRequest(req as any); } catch { user = null; }
      if (!user) { res.status(401).json({ error: "Unauthorized" }); return; }
      const key = typeof req.query.key === "string" ? req.query.key : "";
      if (!key.startsWith("grooming-reports/")) { res.status(400).json({ error: "Invalid report photo" }); return; }
      const db = await getDb();
      if (!db) { res.status(503).json({ error: "Database unavailable" }); return; }
      const [image] = await db.select({ photoData: uploadedImages.photoData, photoContentType: uploadedImages.photoContentType })
        .from(uploadedImages).where(eq(uploadedImages.storageKey, key)).limit(1);
      if (!image) { res.status(404).json({ error: "Report photo unavailable" }); return; }
      res.set({ "Content-Type": servableImageType(image.photoContentType), "Cache-Control": "private, max-age=86400" });
      res.send(Buffer.from(image.photoData, "base64"));
    } catch (err: any) {
      console.error("[grooming-report-photo]", err);
      res.status(404).json({ error: "Report photo unavailable" });
    }
  });

  // Serves a grooming card's own before/after photo to whoever holds the
  // card's share link.
  //
  // /api/grooming-report-photo above needs a staff session, so without this a
  // client opening /card/:token saw two broken images — the photos are the
  // part of the card they actually want.
  //
  // Scoped to the card rather than taking a key: the token unlocks THAT
  // report's photos (before, after and its extras) and nothing else, so a share link can never be bent
  // into a reader for the whole uploaded_images table.
  app.get("/api/card/:token/photo/:which", async (req, res) => {
    try {
      const { isGroomingShareToken } = await import("@shared/groomingShareToken");
      const token = String(req.params.token ?? "");
      const which = String(req.params.which ?? "");
      const { extraPhotoIndexFromParam, parseExtraPhotos } = await import("@shared/groomingExtraPhotos");
      // `extra-<n>` is the report's nth extra photo (ticket 0145), zero-based.
      const extraIndex = extraPhotoIndexFromParam(which);
      if (!isGroomingShareToken(token) || (which !== "before" && which !== "after" && extraIndex === null)) {
        res.status(404).json({ error: "Photo unavailable" });
        return;
      }
      const db = await getDb();
      if (!db) { res.status(503).json({ error: "Database unavailable" }); return; }
      const [report] = await db
        .select({ beforeKey: groomingReports.beforePhotoKey, afterKey: groomingReports.afterPhotoKey, extraPhotos: groomingReports.extraPhotos })
        .from(groomingReports)
        .where(and(
          eq(groomingReports.shareToken, token),
          // Same rule as the card itself: a draft does not resolve.
          eq(groomingReports.status, "sent"),
        ))
        .limit(1);
      const key = extraIndex !== null
        // parseExtraPhotos holds every key to the grooming-report upload
        // shape, so a saved list can only ever point at a report photo.
        ? parseExtraPhotos(report?.extraPhotos)[extraIndex]?.key
        : which === "before" ? report?.beforeKey : report?.afterKey;
      if (!key) { res.status(404).json({ error: "Photo unavailable" }); return; }
      const [image] = await db
        .select({ photoData: uploadedImages.photoData, photoContentType: uploadedImages.photoContentType })
        .from(uploadedImages).where(eq(uploadedImages.storageKey, key)).limit(1);
      if (!image) { res.status(404).json({ error: "Photo unavailable" }); return; }
      // Public, because the token already gates it and the card is something
      // clients re-open and forward.
      res.set({ "Content-Type": servableImageType(image.photoContentType), "Cache-Control": "public, max-age=86400" });
      res.send(Buffer.from(image.photoData, "base64"));
    } catch (err: any) {
      console.error("[card photo]", err);
      res.status(404).json({ error: "Photo unavailable" });
    }
  });

  // POST /api/upload/staff-grooming-card-photo?appointmentId=123
  // Approved staff may upload only within their own salon tenant.
  app.post("/api/upload/staff-grooming-card-photo", async (req, res) => {
    try {
      let user;
      try { user = await sdk.authenticateRequest(req as any); } catch { user = null; }
      if (!user || user.role !== "staff") { res.status(403).json({ error: "Approved staff access is required" }); return; }
      const appointmentId = Number(req.query.appointmentId);
      if (!Number.isInteger(appointmentId) || appointmentId <= 0) { res.status(400).json({ error: "A valid appointment is required" }); return; }
      const db = await getDb();
      if (!db) { res.status(503).json({ error: "Database unavailable" }); return; }
      const [portalStaff] = await db.select({ id: staff.id, tenantId: staff.tenantId, portalStatus: staff.portalStatus })
        .from(staff).where(eq(staff.userId, user.id)).limit(1);
      if (!portalStaff || portalStaff.portalStatus !== "approved") { res.status(403).json({ error: "Staff access is awaiting approval" }); return; }
      const [appointment] = await db.select({ id: appointments.id }).from(appointments).where(and(
        eq(appointments.id, appointmentId),
        eq(appointments.tenantId, portalStaff.tenantId),
      )).limit(1);
      if (!appointment) { res.status(403).json({ error: "This appointment is not available to your salon staff profile" }); return; }
      const contentType = req.headers["content-type"] ?? "image/jpeg";
      if (!acceptedImageType(contentType)) { res.status(400).json({ error: "Only image uploads are allowed" }); return; }
      const buffer: Buffer = req.body;
      if (!buffer?.length) { res.status(400).json({ error: "Empty file" }); return; }
      if (buffer.length > 20 * 1024 * 1024) { res.status(413).json({ error: "File too large (max 20 MB)" }); return; }
      const compressed = await compressForStorage(buffer, String(contentType));
      const ext = compressed.contentType.split("/")[1]?.split(";")[0] ?? "jpg";
      const key = `grooming-reports/staff/${appointmentId}/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`;
      await db.insert(uploadedImages).values({
        storageKey: key,
        photoData: compressed.buffer.toString("base64"),
        photoContentType: compressed.contentType,
      });
      res.json({ url: `/api/grooming-report-photo?key=${encodeURIComponent(key)}`, key });
    } catch (err: any) {
      console.error("[upload/staff-grooming-card-photo]", err);
      res.status(err instanceof NotAPhotoError ? 400 : 500).json({ error: err.message ?? "Upload failed" });
    }
  });

  // POST /api/upload/pet-groom-photo?petId=123&caption=...&appointmentId=456
  // Stores the photo directly in the database (same approach as the pet
  // profile photo below) rather than external Forge storage, which isn't
  // configured in this environment. Creates the pet_photos row in one step
  // \u2014 the client just needs to refetch afterward, no separate tRPC call.
  app.post(
    "/api/upload/pet-groom-photo",
    async (req, res) => {
      try {
        let user;
        try { user = await sdk.authenticateRequest(req as any); } catch { user = null; }
        if (!user) { res.status(401).json({ error: "Unauthorized" }); return; }
        const petId = Number(req.query.petId);
        if (!Number.isInteger(petId) || petId <= 0) { res.status(400).json({ error: "Missing or invalid petId" }); return; }
        const contentType = req.headers["content-type"] ?? "image/jpeg";
        if (!acceptedImageType(contentType)) { res.status(400).json({ error: "Only image uploads are allowed" }); return; }
        const buffer: Buffer = req.body;
        if (!buffer || buffer.length === 0) { res.status(400).json({ error: "Empty file" }); return; }
        if (buffer.length > 20 * 1024 * 1024) { res.status(413).json({ error: "File too large (max 20 MB)" }); return; }

        const db = await getDb();
        if (!db) { res.status(503).json({ error: "Database unavailable" }); return; }
        const [pet] = await db.select({ id: pets.id, tenantId: pets.tenantId }).from(pets).where(eq(pets.id, petId)).limit(1);
        // Same answer for "no such dog" and "another salon's dog", so the
        // route cannot be used to probe which ids exist.
        if (!pet || !(await callerCanReachTenant(db, user, pet.tenantId))) { res.status(404).json({ error: "Pet not found" }); return; }

        const appointmentIdParam = req.query.appointmentId ? Number(req.query.appointmentId) : null;
        if (appointmentIdParam !== null) {
          const [appt] = Number.isInteger(appointmentIdParam)
            ? await db.select({ petId: appointments.petId, tenantId: appointments.tenantId })
              .from(appointments).where(eq(appointments.id, appointmentIdParam)).limit(1)
            : [];
          if (!appt || appt.petId !== pet.id || appt.tenantId !== pet.tenantId) {
            res.status(400).json({ error: "That appointment is not this dog's" }); return;
          }
        }
        const caption = typeof req.query.caption === "string" ? req.query.caption.slice(0, 500) : null;
        const compressed = await compressForStorage(buffer, String(contentType));
        const [created] = await db.insert(petPhotos).values({
          tenantId: pet.tenantId,
          petId: pet.id,
          appointmentId: Number.isInteger(appointmentIdParam) ? appointmentIdParam : null,
          url: "", // superseded by the DB-served image below; kept for the not-null column
          storageKey: null,
          caption: caption,
          photoData: compressed.buffer.toString("base64"),
          photoContentType: compressed.contentType,
        });
        const insertId = (created as any).insertId;
        await db.update(petPhotos).set({ url: `/api/pet-photos/${insertId}/image` }).where(eq(petPhotos.id, insertId));
        // This photo is now the dog's face (newest gallery photo wins),
        // so the cached thumbnail is wrong from this moment.
        forgetPetThumb(pet.id);
        res.json({ success: true, id: insertId, url: `/api/pet-photos/${insertId}/image` });
      } catch (err: any) {
        console.error("[upload/pet-groom-photo]", err);
        res.status(err instanceof NotAPhotoError ? 400 : 500).json({ error: err.message ?? "Upload failed" });
      }
    }
  );

  // POST /api/upload/salon-logo — authenticated branding asset, max 5 MB.
  // ── Staff profile photo ────────────────────────────────────────────────────
  // Stored like the salon logo (base64 in uploaded_images) rather than external
  // storage, so it works without Forge credentials. Cropped square and small,
  // because it is only ever shown as a little circular avatar on the calendar
  // and workflow board.
  app.post("/api/upload/staff-photo", async (req, res) => {
    try {
      let user;
      try { user = await sdk.authenticateRequest(req as any); } catch { user = null; }
      if (!user) { res.status(401).json({ error: "Unauthorized" }); return; }
      const contentType = req.headers["content-type"] ?? "image/jpeg";
      if (!acceptedImageType(contentType)) { res.status(400).json({ error: "Only image uploads are allowed" }); return; }
      const buffer: Buffer = req.body;
      if (!buffer?.length) { res.status(400).json({ error: "Empty file" }); return; }
      if (buffer.length > 8 * 1024 * 1024) { res.status(413).json({ error: "File too large (max 8 MB)" }); return; }
      await assertRasterImage(buffer);

      // Square cover-crop at 256px: the avatar is never displayed larger, and it
      // keeps the stored row tiny regardless of what came off the phone.
      let out: Buffer;
      try {
        out = await sharp(buffer, { failOn: "none" })
          .rotate() // honour EXIF orientation before it is discarded
          .resize({ width: 256, height: 256, fit: "cover", position: "attention" })
          .jpeg({ quality: 86, mozjpeg: true })
          .toBuffer();
      } catch (err) {
        // Do NOT fall back to storing the original bytes. They would be saved
        // under a .jpg key with photoContentType "image/jpeg" while actually
        // being whatever sharp could not read. The browser would then get those
        // bytes labelled as JPEG, fail to decode them, and StaffAvatar would
        // silently fall back to initials — the upload reporting success while
        // the photo never appears. Fail loudly instead.
        console.error("[upload/staff-photo] could not process image:", err);
        res.status(415).json({
          error: "That image could not be processed. Please try a JPEG, PNG or WebP.",
        });
        return;
      }

      const key = `staff-photos/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.jpg`;
      const db = await getDb();
      if (!db) { res.status(503).json({ error: "Database unavailable" }); return; }
      await db.insert(uploadedImages).values({
        storageKey: key,
        photoData: out.toString("base64"),
        photoContentType: "image/jpeg",
      });
      res.json({ url: `/api/staff-photo?key=${encodeURIComponent(key)}`, key });
    } catch (err: any) {
      console.error("[upload/staff-photo]", err);
      res.status(err instanceof NotAPhotoError ? 400 : 500).json({ error: err.message ?? "Upload failed" });
    }
  });

  // Serves a staff profile photo by key. Requires a signed-in user: unlike the
  // salon logo this is a photograph of an employee, so it is not public,
  // except a groomer's chosen online booking photo (see below).
  app.get("/api/staff-photo", async (req, res) => {
    try {
      let user;
      try { user = await sdk.authenticateRequest(req as any); } catch { user = null; }
      const key = typeof req.query.key === "string" ? req.query.key : "";
      if (!key.startsWith("staff-photos/")) { res.status(user ? 400 : 401).json({ error: user ? "Invalid photo" : "Unauthorized" }); return; }
      const db = await getDb();
      if (!db) { res.status(503).json({ error: "Database unavailable" }); return; }
      // Not signed in: only a groomer's chosen online booking photo loads, for
      // the public booking page (ticket 0107, shared/staffPhotoAccess.ts).
      // The response stays "private" cache so no shared cache keeps it.
      if (!user) {
        const [groomer] = await db.select({ isActive: staff.isActive, onlineBookable: staff.onlineBookable })
          .from(staff).where(and(inArray(staff.onlineProfilePhotoUrl, staffPhotoUrlVariants(key)), eq(staff.isActive, true), eq(staff.onlineBookable, true))).limit(1);
        if (!isPublicStaffPhoto(groomer)) { res.status(401).json({ error: "Unauthorized" }); return; }
      }
      const [image] = await db.select({ photoData: uploadedImages.photoData, photoContentType: uploadedImages.photoContentType })
        .from(uploadedImages).where(eq(uploadedImages.storageKey, key)).limit(1);
      if (!image) { res.status(404).json({ error: "Photo unavailable" }); return; }
      res.set({ "Content-Type": servableImageType(image.photoContentType), "Cache-Control": "private, max-age=86400" });
      res.send(Buffer.from(image.photoData, "base64"));
    } catch (err: any) {
      console.error("[staff-photo]", err);
      res.status(404).json({ error: "Photo unavailable" });
    }
  });

  app.post("/api/upload/salon-logo", async (req, res) => {
    try {
      let user;
      try { user = await sdk.authenticateRequest(req as any); } catch { user = null; }
      if (!user) { res.status(401).json({ error: "Unauthorized" }); return; }
      const contentType = req.headers["content-type"] ?? "image/png";
      if (!acceptedImageType(contentType)) { res.status(400).json({ error: "Only image uploads are allowed" }); return; }
      const buffer: Buffer = req.body;
      if (!buffer?.length) { res.status(400).json({ error: "Empty file" }); return; }
      if (buffer.length > 5 * 1024 * 1024) { res.status(413).json({ error: "File too large (max 5 MB)" }); return; }
      const compressed = await compressLogoForStorage(buffer, String(contentType));
      const ext = compressed.contentType.split("/")[1]?.split(";")[0] ?? "png";
      const key = `salon-branding/logos/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`;
      const db = await getDb();
      if (!db) { res.status(503).json({ error: "Database unavailable" }); return; }
      await db.insert(uploadedImages).values({
        storageKey: key,
        photoData: compressed.buffer.toString("base64"),
        photoContentType: compressed.contentType,
      });
      res.json({ url: `/api/salon-logo?key=${encodeURIComponent(key)}`, key });
    } catch (err: any) {
      console.error("[upload/salon-logo]", err);
      res.status(err instanceof NotAPhotoError ? 400 : 500).json({ error: err.message ?? "Upload failed" });
    }
  });

  // Serves the salon logo by key. Public (no auth) since it may be shown on
  // the client portal and other unauthenticated surfaces too.
  app.get("/api/salon-logo", async (req, res) => {
    try {
      const key = typeof req.query.key === "string" ? req.query.key : "";
      if (!key.startsWith("salon-branding/")) { res.status(400).json({ error: "Invalid logo" }); return; }
      const db = await getDb();
      if (!db) { res.status(503).json({ error: "Database unavailable" }); return; }
      const [image] = await db.select({ photoData: uploadedImages.photoData, photoContentType: uploadedImages.photoContentType })
        .from(uploadedImages).where(eq(uploadedImages.storageKey, key)).limit(1);
      if (!image) { res.status(404).json({ error: "Logo unavailable" }); return; }
      res.set({ "Content-Type": servableImageType(image.photoContentType), "Cache-Control": "public, max-age=86400" });
      res.send(Buffer.from(image.photoData, "base64"));
    } catch (err: any) {
      console.error("[salon-logo]", err);
      res.status(404).json({ error: "Logo unavailable" });
    }
  });

  // GET /api/pets/:id/photo — a dog's profile photo, straight from the
  // database (base64, from the MoeGo migration) rather than external storage.
  //
  // Served RESIZED by default. The stored photos are full-size camera images -
  // up to about a megabyte each - and the Workflow board draws them as 28px
  // circles. A full board is 38 dogs, so the untouched originals meant tens of
  // megabytes to render one screen, and on the salon's iPad the photos simply
  // never arrived. `?size=full` returns the original for the profile page.
  //
  // Falls back to the dog's most recent gallery photo when no profile photo
  // has been set, so a picture taken at grooming shows up on the board without
  // anyone having to set it as the profile.
  const PET_THUMB_PX = 96;
  /*
   * A minute, not a day.
   *
   * At max-age=86400 a browser that had drawn the board once kept
   * serving the old face for twenty-four hours, so deleting the wrong
   * dog's photo looked like it had failed and staff stopped trying.
   * The server-side cache above makes a re-fetch cheap, so the only
   * cost of a short life here is a conditional request.
   */
  const PET_PHOTO_CACHE = "private, max-age=60";

  app.get("/api/pets/:id/photo", async (req, res) => {
    try {
      let user;
      try { user = await sdk.authenticateRequest(req as any); } catch { user = null; }
      if (!user) { res.status(401).json({ error: "Unauthorized" }); return; }
      const petId = Number(req.params.id);
      if (!Number.isInteger(petId) || petId <= 0) { res.status(400).json({ error: "Invalid pet id" }); return; }
      const wantsFull = req.query.size === "full";

      // Tenant first, before the thumbnail cache: the cache is keyed by
      // pet id alone and would otherwise answer for any salon's dog.
      const db = await getDb();
      if (!db) { res.status(503).json({ error: "Database unavailable" }); return; }
      const [owner] = await db.select({ tenantId: pets.tenantId }).from(pets).where(eq(pets.id, petId)).limit(1);
      if (!owner || !(await callerCanReachTenant(db, user, owner.tenantId))) { res.status(404).json({ error: "No photo" }); return; }

      if (!wantsFull) {
        const cached = getPetThumb(petId);
        if (cached) {
          res.set({ "Content-Type": "image/jpeg", "Cache-Control": PET_PHOTO_CACHE });
          res.send(cached);
          return;
        }
      }

      const [pet] = await db.select({ photoData: pets.photoData, photoContentType: pets.photoContentType })
        .from(pets).where(eq(pets.id, petId)).limit(1);

      /*
       * The newest gallery photo wins and pets.photo_data is the
       * fallback — see shared/petProfilePhoto.ts for why round this
       * way. The short version: the column cannot be written or
       * cleared by anything in the app, so while it won, a dog whose
       * imported photo was wrong could never be corrected.
       */
      const [gallery] = await db.select({ photoData: petPhotos.photoData, photoContentType: petPhotos.photoContentType })
        .from(petPhotos)
        .where(eq(petPhotos.petId, petId))
        .orderBy(desc(petPhotos.takenAt))
        .limit(1);
      const chosen = choosePetPhoto({
        newestGalleryPhoto: gallery ? { data: gallery.photoData, contentType: gallery.photoContentType } : null,
        profilePhoto: pet ? { data: pet.photoData, contentType: pet.photoContentType } : null,
      });
      const data = chosen.data;
      const contentType = chosen.contentType;
      if (!data) { res.status(404).json({ error: "No photo" }); return; }

      const original = Buffer.from(data, "base64");
      if (wantsFull) {
        res.set({ "Content-Type": servableImageType(contentType || "image/jpeg"), "Cache-Control": PET_PHOTO_CACHE });
        res.send(original);
        return;
      }

      // A failed resize must not blank the board: fall back to the original.
      let thumb = original;
      try {
        thumb = await sharp(original, { failOn: "none" })
          .rotate()
          .resize({ width: PET_THUMB_PX, height: PET_THUMB_PX, fit: "cover", position: "attention" })
          .jpeg({ quality: 72, mozjpeg: true })
          .toBuffer();
        setPetThumb(petId, thumb);
      } catch (err) {
        console.error("[pets/:id/photo] resize failed, serving original", err);
      }
      res.set({ "Content-Type": "image/jpeg", "Cache-Control": PET_PHOTO_CACHE });
      res.send(thumb);
    } catch (err: any) {
      console.error("[pets/:id/photo]", err);
      res.status(500).json({ error: err.message ?? "Failed to load photo" });
    }
  });

  // GET /api/portal/pets/:id/photo — the same thumbnail, for the CLIENT
  // PORTAL (ticket 0120, Lauren 01/12/2026: "Just want the dogs profile
  // pics we have show up on their portal near their names"). The staff route
  // above needs a staff login; this one needs the portal's own sign-in (its
  // session cookie, or ?token= for a portal link) and serves only a dog that
  // belongs to that client, in that salon, and is not archived. Anything else
  // is a plain 404, so it cannot be used to find out which dog ids exist.
  app.get("/api/portal/pets/:id/photo", async (req, res) => {
    try {
      const petId = Number(req.params.id);
      if (!Number.isInteger(petId) || petId <= 0) { res.status(404).json({ error: "No photo" }); return; }
      const db = await getDb();
      if (!db) { res.status(503).json({ error: "Database unavailable" }); return; }
      const token = typeof req.query.token === "string" ? req.query.token : undefined;
      const who = await identifyPortalClient(db, token, req);
      if (!who.ok) { res.status(401).json({ error: "Please sign in to your client portal" }); return; }
      const [pet] = await db.select({ id: pets.id, clientId: pets.clientId, tenantId: pets.tenantId, status: pets.status, photoData: pets.photoData, photoContentType: pets.photoContentType })
        .from(pets).where(eq(pets.id, petId)).limit(1);
      if (!portalMayShowPetPhoto(pet, who.identity)) {
        res.status(404).json({ error: "No photo" });
        return;
      }
      const cached = getPetThumb(petId);
      if (cached) {
        res.set({ "Content-Type": "image/jpeg", "Cache-Control": PET_PHOTO_CACHE });
        res.send(cached);
        return;
      }
      const [gallery] = await db.select({ photoData: petPhotos.photoData, photoContentType: petPhotos.photoContentType })
        .from(petPhotos)
        .where(eq(petPhotos.petId, petId))
        .orderBy(desc(petPhotos.takenAt))
        .limit(1);
      const chosen = choosePetPhoto({
        newestGalleryPhoto: gallery ? { data: gallery.photoData, contentType: gallery.photoContentType } : null,
        profilePhoto: { data: pet.photoData, contentType: pet.photoContentType },
      });
      if (!chosen.data) { res.status(404).json({ error: "No photo" }); return; }
      const original = Buffer.from(chosen.data, "base64");
      let thumb = original;
      try {
        thumb = await sharp(original, { failOn: "none" })
          .rotate()
          .resize({ width: PET_THUMB_PX, height: PET_THUMB_PX, fit: "cover", position: "attention" })
          .jpeg({ quality: 72, mozjpeg: true })
          .toBuffer();
        setPetThumb(petId, thumb);
      } catch (err) {
        console.error("[portal/pets/:id/photo] resize failed, serving original", err);
      }
      res.set({ "Content-Type": "image/jpeg", "Cache-Control": PET_PHOTO_CACHE });
      res.send(thumb);
    } catch (err: any) {
      console.error("[portal/pets/:id/photo]", err);
      res.status(500).json({ error: "Failed to load photo" });
    }
  });

  // GET /api/pet-photos/:id/image — serves one groom-photo-gallery entry
  // stored directly in the database (see the upload route above).
  app.get("/api/pet-photos/:id/image", async (req, res) => {
    try {
      let user;
      try { user = await sdk.authenticateRequest(req as any); } catch { user = null; }
      if (!user) { res.status(401).json({ error: "Unauthorized" }); return; }
      const photoId = Number(req.params.id);
      if (!Number.isInteger(photoId) || photoId <= 0) { res.status(400).json({ error: "Invalid photo id" }); return; }
      const db = await getDb();
      if (!db) { res.status(503).json({ error: "Database unavailable" }); return; }
      const [photo] = await db.select({ tenantId: petPhotos.tenantId, photoData: petPhotos.photoData, photoContentType: petPhotos.photoContentType })
        .from(petPhotos).where(eq(petPhotos.id, photoId)).limit(1);
      if (!photo?.photoData || !(await callerCanReachTenant(db, user, photo.tenantId))) { res.status(404).json({ error: "No photo" }); return; }
      const buffer = Buffer.from(photo.photoData, "base64");
      res.set({
        "Content-Type": servableImageType(photo.photoContentType || "image/jpeg"),
        "Cache-Control": "private, max-age=86400",
      });
      res.send(buffer);
    } catch (err: any) {
      console.error("[pet-photos/:id/image]", err);
      res.status(500).json({ error: err.message ?? "Failed to load photo" });
    }
  });

  // POST /api/upload/client-photo?token=<32 hex>
  //
  // The one upload route with no login behind it. The token IS the
  // authority: it was texted to one client, it expires in a week, it can
  // be revoked, and it stops accepting after MAX_PHOTOS_PER_REQUEST. The
  // client holding it is on their phone with no account and no intention
  // of making one, which is the entire reason the feature exists.
  //
  // Nothing from the request decides whose photo it is. The client, the
  // tenant and the dog all come off the stored row, so a token cannot be
  // pointed at somebody else's record by adding a query parameter.
  app.post("/api/upload/client-photo", async (req, res) => {
    try {
      const token = typeof req.query.token === "string" ? req.query.token : "";
      if (!/^[0-9a-f]{32}$/.test(token)) { res.status(400).json({ error: "This photo link is not valid." }); return; }
      const db = await getDb();
      if (!db) { res.status(503).json({ error: "Database unavailable" }); return; }

      const [request] = await db.select({
        id: clientPhotoRequests.id,
        tenantId: clientPhotoRequests.tenantId,
        clientId: clientPhotoRequests.clientId,
        petId: clientPhotoRequests.petId,
        expiresAt: clientPhotoRequests.expiresAt,
        revokedAt: clientPhotoRequests.revokedAt,
        uploadCount: clientPhotoRequests.uploadCount,
      }).from(clientPhotoRequests)
        .where(eq(clientPhotoRequests.tokenHash, hashClientPhotoToken(token)))
        .limit(1);
      // An unknown token and a dead one read the same, so this cannot be
      // used to find out which links are live.
      if (!request) { res.status(404).json({ error: "This photo link is not valid. Please ask the salon for a new one." }); return; }
      const state = photoRequestState(request);
      if (!state.ok) { res.status(410).json({ error: state.message }); return; }

      const contentType = req.headers["content-type"] ?? "image/jpeg";
      if (!acceptedImageType(contentType)) { res.status(400).json({ error: "Please choose a photo." }); return; }
      const buffer: Buffer = req.body;
      if (!buffer?.length) { res.status(400).json({ error: "That file was empty - please try again." }); return; }
      if (buffer.length > 20 * 1024 * 1024) { res.status(413).json({ error: "That photo is too large (max 20 MB)." }); return; }

      const compressed = await compressForStorage(buffer, String(contentType));
      const ext = compressed.contentType.split("/")[1]?.split(";")[0] ?? "jpg";
      const key = `client-photos/${request.tenantId}/${request.clientId}/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`;

      await db.insert(uploadedImages).values({
        storageKey: key,
        photoData: compressed.buffer.toString("base64"),
        photoContentType: compressed.contentType,
      });
      await db.insert(clientPhotos).values({
        tenantId: request.tenantId, clientId: request.clientId,
        requestId: request.id, petId: request.petId,
        storageKey: key, contentType: compressed.contentType, byteSize: compressed.buffer.length,
      });
      // In SQL, not read-then-written: two photos sent at once must not
      // both see the same count and slip past the ceiling.
      await db.update(clientPhotoRequests).set({
        uploadCount: sql`${clientPhotoRequests.uploadCount} + 1`,
        lastUploadAt: new Date(),
      }).where(eq(clientPhotoRequests.id, request.id));

      res.json({ ok: true, remaining: Math.max(0, state.remaining - 1) });
    } catch (err: any) {
      console.error("[upload/client-photo]", err);
      res.status(500).json({ error: "We could not save that photo. Please try again." });
    }
  });

  // GET /api/client-photo?key=... — staff only, and only their own salon's.
  app.get("/api/client-photo", async (req, res) => {
    try {
      let user;
      try { user = await sdk.authenticateRequest(req as any); } catch { user = null; }
      if (!user) { res.status(401).json({ error: "Unauthorized" }); return; }
      const key = typeof req.query.key === "string" ? req.query.key : "";
      if (!key.startsWith("client-photos/")) { res.status(400).json({ error: "Invalid photo" }); return; }
      const db = await getDb();
      if (!db) { res.status(503).json({ error: "Database unavailable" }); return; }

      // Tenant comes off the photo row, then is checked against the
      // viewer. A key alone must not be enough to read another salon's
      // client photos, however it was come by.
      const [photo] = await db.select({ tenantId: clientPhotos.tenantId })
        .from(clientPhotos).where(eq(clientPhotos.storageKey, key)).limit(1);
      if (!photo) { res.status(404).json({ error: "Photo not found" }); return; }
      // Was a restricted-staff-only check, which waved every admin
      // through — including the admin of any other salon.
      if (!(await callerCanReachTenant(db, user, photo.tenantId))) {
        res.status(403).json({ error: "This photo is not available to your salon profile" }); return;
      }

      const [image] = await db.select({ photoData: uploadedImages.photoData, photoContentType: uploadedImages.photoContentType })
        .from(uploadedImages).where(eq(uploadedImages.storageKey, key)).limit(1);
      if (!image) { res.status(404).json({ error: "Photo not found" }); return; }
      res.setHeader("Content-Type", servableImageType(image.photoContentType));
      res.setHeader("Cache-Control", "private, max-age=3600");
      res.send(Buffer.from(image.photoData, "base64"));
    } catch (err: any) {
      console.error("[client-photo]", err);
      res.status(500).json({ error: err.message ?? "Failed to load photo" });
    }
  });
}
