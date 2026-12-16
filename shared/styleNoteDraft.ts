/**
 * The style-note draft in the appointment dialog.
 *
 * A draft belongs to exactly ONE pet, and that is the whole point of this
 * file. On 13/10/2026 Lauren entered a style for Teddy, opened Maisie's box
 * and found Teddy's blade sizes and Teddy's photo sitting in the form under
 * Maisie's name.
 *
 * The dialog clears the draft only after a successful save. Closing the
 * dialog did not clear it, and nor did switching dogs inside it, so whatever
 * was typed for one dog survived into the next one's form. Pressing Save
 * there writes the stale fields against the NEW pet's id — a dog gets another
 * dog's grooming instructions and another dog's photo, permanently. A wrong
 * blade length is a welfare problem, not a cosmetic one.
 *
 * `activeStylePetId` is the identity the draft is tied to. It was written
 * inline as `selectedStylePetId ?? editAppt.petId` at five separate call
 * sites, which is exactly the duplication that drifts.
 */

export type StyleNoteDraft = {
  note: string;
  serviceType: string;
  bladeSize: string;
  combSize: string;
  bodyLength: string;
  headStyle: string;
  faceStyle: string;
  earStyle: string;
  legStyle: string;
  tailStyle: string;
  warnings: string;
  alertLevel: string;
  photoUrl: string;
  photoKey: string;
};

export const EMPTY_STYLE_NOTE_DRAFT: StyleNoteDraft = {
  note: "", serviceType: "", bladeSize: "", combSize: "", bodyLength: "",
  headStyle: "", faceStyle: "", earStyle: "", legStyle: "", tailStyle: "",
  warnings: "", alertLevel: "", photoUrl: "", photoKey: "",
};

/** Every field a saved note can carry into a draft. */
export type StyleNoteSource = Partial<Record<keyof StyleNoteDraft, string | null>>;

/**
 * Which pet a style draft is for.
 *
 * The dialog opens on one appointment but a multi-dog family can be switched
 * between inside it, so the selected dog wins when there is one.
 */
export function activeStylePetId(input: {
  selectedStylePetId?: number | null;
  appointmentPetId?: number | null;
}): number | null {
  return input.selectedStylePetId ?? input.appointmentPetId ?? null;
}

/**
 * Load a saved note into a fresh draft — "Use last style" and the "↩ Use"
 * button on a past note.
 *
 * `photoKey` is deliberately NOT carried over. The key is the S3 object this
 * note owns; a new note that merely shows the same picture must not claim it,
 * or deleting the new note would take the original note's photo with it. The
 * URL is enough to display it.
 */
export function styleDraftFromNote(note: StyleNoteSource | null | undefined): StyleNoteDraft {
  if (!note) return { ...EMPTY_STYLE_NOTE_DRAFT };
  const draft = { ...EMPTY_STYLE_NOTE_DRAFT };
  for (const key of Object.keys(EMPTY_STYLE_NOTE_DRAFT) as Array<keyof StyleNoteDraft>) {
    draft[key] = note[key] ?? "";
  }
  draft.photoKey = "";
  return draft;
}

/**
 * Has anything been entered? Used to tell a draft that is merely untouched
 * from one carrying another dog's work.
 */
export function isStyleDraftEmpty(draft: StyleNoteDraft): boolean {
  return (Object.keys(EMPTY_STYLE_NOTE_DRAFT) as Array<keyof StyleNoteDraft>)
    .every((key) => (draft[key] ?? "") === "");
}

/**
 * What "Save changes" writes when a saved style card is corrected.
 *
 * Lauren, 16/12/2026: "I need an edit button on the groom styles.. I
 * accidently put Poodle feet when there is in fact NOT Poodle feet." A saved
 * card could only be deleted or copied into a new one, so a wrong tag stayed
 * in the dog's history for the next groomer to follow.
 *
 * An emptied box clears that field (null), it does not leave the old value.
 *
 * The photo follows the rule in `styleDraftFromNote`: an edited draft never
 * carries the card's own photoKey, so
 *   - no photo in the draft  -> the card loses its photo (url and key null);
 *   - a newly uploaded photo -> the new url AND its key are written;
 *   - the same photo as before -> the url is written and the key is left
 *     alone (`photoKey` undefined), so the card keeps owning its picture.
 */
export type StyleNoteEdit = {
  note: string;
  serviceType: string | null;
  bladeSize: string | null;
  combSize: string | null;
  bodyLength: string | null;
  headStyle: string | null;
  faceStyle: string | null;
  earStyle: string | null;
  legStyle: string | null;
  tailStyle: string | null;
  warnings: string | null;
  alertLevel: string | null;
  photoUrl: string | null;
  photoKey: string | null | undefined;
};

export function styleNoteEditFromDraft(draft: StyleNoteDraft): StyleNoteEdit {
  const orNull = (value: string) => (value.trim() === "" ? null : value);
  const photoUrl = orNull(draft.photoUrl);
  return {
    note: draft.note,
    serviceType: orNull(draft.serviceType),
    bladeSize: orNull(draft.bladeSize),
    combSize: orNull(draft.combSize),
    bodyLength: orNull(draft.bodyLength),
    headStyle: orNull(draft.headStyle),
    faceStyle: orNull(draft.faceStyle),
    earStyle: orNull(draft.earStyle),
    legStyle: orNull(draft.legStyle),
    tailStyle: orNull(draft.tailStyle),
    warnings: orNull(draft.warnings),
    alertLevel: orNull(draft.alertLevel),
    photoUrl,
    photoKey: photoUrl === null ? null : draft.photoKey !== "" ? draft.photoKey : undefined,
  };
}
