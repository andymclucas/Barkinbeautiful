/**
 * Extra photos on a grooming card — the ones that are not the before or the
 * after (ticket 0145, 04/12/2026: "So I can add pictures of teeth to their
 * file for the owners").
 *
 * Stored on the report itself, in `grooming_reports.extra_photos`, as a JSON
 * array of `{ key, caption }`. Not in `pet_photos`: the newest row there
 * becomes the dog's profile face, so a photo of its teeth would turn into
 * its avatar.
 *
 * Only the storage KEY is kept, never a URL. Each place that shows the photo
 * builds the URL its reader can actually open — a staff session route for
 * staff, the card's own token route for a client.
 */

export type GroomingExtraPhoto = { key: string; caption: string };

export const MAX_EXTRA_PHOTOS = 6;
export const MAX_EXTRA_PHOTO_CAPTION_LENGTH = 80;

/**
 * The keys POST /api/upload/grooming-report-photo and
 * /api/upload/staff-grooming-card-photo hand back:
 *   grooming-reports/photos/<ms>-<random>.<ext>
 *   grooming-reports/staff/<appointmentId>/<ms>-<random>.<ext>
 *
 * Pinned to that shape because a key saved here is later served by the
 * public card route to anyone holding the link — a looser check would let a
 * saved key point at some other row of uploaded_images.
 */
const REPORT_PHOTO_KEY = /^grooming-reports\/(?:photos|staff\/\d+)\/\d+-[a-z0-9]+\.[a-z0-9+-]{1,16}$/;

export function isGroomingReportPhotoKey(key: unknown): key is string {
  return typeof key === "string" && key.length <= 255 && REPORT_PHOTO_KEY.test(key);
}

export type ExtraPhotosValidation =
  | { ok: true; photos: GroomingExtraPhoto[] }
  | { ok: false; error: string };

/**
 * Strict check of what staff are saving. Captions are trimmed; an empty
 * caption is allowed (the photo can speak for itself).
 */
export function validateExtraPhotos(input: ReadonlyArray<{ key: unknown; caption?: unknown }>): ExtraPhotosValidation {
  if (input.length > MAX_EXTRA_PHOTOS) {
    return { ok: false, error: `A grooming card can carry at most ${MAX_EXTRA_PHOTOS} extra photos` };
  }
  const photos: GroomingExtraPhoto[] = [];
  const seen = new Set<string>();
  for (const item of input) {
    if (!isGroomingReportPhotoKey(item.key)) return { ok: false, error: "One of the extra photos is not a grooming card upload" };
    if (seen.has(item.key)) return { ok: false, error: "The same extra photo was added twice" };
    seen.add(item.key);
    const caption = typeof item.caption === "string" ? item.caption.trim() : "";
    if (caption.length > MAX_EXTRA_PHOTO_CAPTION_LENGTH) {
      return { ok: false, error: `Photo captions are limited to ${MAX_EXTRA_PHOTO_CAPTION_LENGTH} characters` };
    }
    photos.push({ key: item.key, caption });
  }
  return { ok: true, photos };
}

/** What goes in the column. Null for none, so an emptied list reads like a report that never had any. */
export function serializeExtraPhotos(photos: ReadonlyArray<GroomingExtraPhoto>): string | null {
  return photos.length ? JSON.stringify(photos.map(({ key, caption }) => ({ key, caption }))) : null;
}

/**
 * Reads the column back. Forgiving, because it runs on every card view: bad
 * JSON or a malformed entry yields fewer photos, never a broken card. Entries
 * are still held to the key shape and the limits, so nothing that slipped in
 * is ever served.
 */
export function parseExtraPhotos(stored: string | null | undefined): GroomingExtraPhoto[] {
  if (!stored) return [];
  let raw: unknown;
  try {
    raw = JSON.parse(stored);
  } catch {
    return [];
  }
  if (!Array.isArray(raw)) return [];
  const photos: GroomingExtraPhoto[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const { key, caption } = item as { key?: unknown; caption?: unknown };
    if (!isGroomingReportPhotoKey(key) || seen.has(key)) continue;
    seen.add(key);
    const text = typeof caption === "string" ? caption.trim().slice(0, MAX_EXTRA_PHOTO_CAPTION_LENGTH) : "";
    photos.push({ key, caption: text });
    if (photos.length === MAX_EXTRA_PHOTOS) break;
  }
  return photos;
}

/**
 * The `:which` segment of /api/card/:token/photo/:which for an extra photo:
 * `extra-0` is the first. Returns the index, or null if the segment is not
 * an extra-photo one.
 */
export function extraPhotoIndexFromParam(which: string): number | null {
  const match = /^extra-(\d)$/.exec(which);
  if (!match) return null;
  const index = Number(match[1]);
  return index < MAX_EXTRA_PHOTOS ? index : null;
}

export function extraPhotoCardParam(index: number): string {
  return `extra-${index}`;
}

/** A client-facing extra photo: the URL its reader can open, and the caption. No key. */
export type ClientExtraPhoto = { url: string; caption: string };
