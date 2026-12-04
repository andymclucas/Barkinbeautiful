import { ImagePlus, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MAX_EXTRA_PHOTOS, MAX_EXTRA_PHOTO_CAPTION_LENGTH } from "@shared/groomingExtraPhotos";

/**
 * Extra photos on a grooming card — teeth, a lump, a hot spot — beyond the
 * before and after (ticket 0145). Rules live in shared/groomingExtraPhotos.ts.
 *
 * Photos are fitted whole on a light grey ground, the same as the before and
 * after since ticket 0130: a cropped teeth photo is no use to an owner.
 */

/** A photo as a reader sees it: something it can open, and its caption. */
export type ExtraPhotoView = { src: string; caption: string };

export function GroomingExtraPhotoGallery({ photos, petName, className }: {
  photos: ReadonlyArray<ExtraPhotoView>;
  petName: string;
  className?: string;
}) {
  if (photos.length === 0) return null;
  return (
    <div className={["grid grid-cols-2 gap-3", className].filter(Boolean).join(" ")}>
      {photos.map((photo, index) => (
        <figure key={`${photo.src}-${index}`} className="space-y-1">
          <img
            src={photo.src}
            alt={photo.caption ? `${petName}: ${photo.caption}` : `${petName}, photo ${index + 1}`}
            className="aspect-square w-full rounded-lg border bg-slate-100 object-contain"
          />
          {photo.caption && <figcaption className="text-center text-xs text-muted-foreground">{photo.caption}</figcaption>}
        </figure>
      ))}
    </div>
  );
}

/** The staff editor: add up to six, caption each, remove. */
export function GroomingExtraPhotosEditor({ photos, uploading, onAdd, onCaptionChange, onRemove }: {
  photos: ReadonlyArray<ExtraPhotoView>;
  uploading: boolean;
  onAdd: (file: File) => void;
  onCaptionChange: (index: number, caption: string) => void;
  onRemove: (index: number) => void;
}) {
  const full = photos.length >= MAX_EXTRA_PHOTOS;
  return (
    <div className="space-y-1.5">
      <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        Extra photos <span className="font-normal normal-case">({photos.length}/{MAX_EXTRA_PHOTOS})</span>
      </Label>
      {photos.length > 0 && (
        <div className="grid grid-cols-2 gap-3">
          {photos.map((photo, index) => (
            <div key={`${photo.src}-${index}`} className="space-y-1">
              <div className="relative">
                <img src={photo.src} alt={photo.caption || `Extra photo ${index + 1}`} className="h-20 w-full rounded-lg border bg-slate-100 object-contain" />
                <button
                  type="button"
                  aria-label={`Remove extra photo ${index + 1}`}
                  className="absolute right-1 top-1 rounded-full bg-black/60 p-0.5 text-white"
                  onClick={() => onRemove(index)}
                ><X className="h-3 w-3" /></button>
              </div>
              <Input
                aria-label={`Caption for extra photo ${index + 1}`}
                placeholder="Caption, e.g. Teeth"
                maxLength={MAX_EXTRA_PHOTO_CAPTION_LENGTH}
                value={photo.caption}
                onChange={e => onCaptionChange(index, e.target.value)}
                className="h-7 text-xs"
              />
            </div>
          ))}
        </div>
      )}
      {!full && (
        <label className="flex h-12 cursor-pointer items-center justify-center gap-1.5 rounded-lg border-2 border-dashed text-muted-foreground transition-colors hover:border-primary hover:text-primary">
          {uploading ? (
            <span className="text-xs">Uploading...</span>
          ) : (
            <><ImagePlus className="h-4 w-4" /><span className="text-xs">Add a photo (teeth, skin, anything worth showing)</span></>
          )}
          <input
            type="file"
            accept="image/*"
            aria-label="Add an extra photo"
            className="hidden"
            disabled={uploading}
            onChange={e => { const f = e.target.files?.[0]; if (f) onAdd(f); e.target.value = ""; }}
          />
        </label>
      )}
    </div>
  );
}
