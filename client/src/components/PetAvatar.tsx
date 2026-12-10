import { useEffect, useState } from "react";
import { Dog } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/**
 * Small circular pet photo, falling back to an initial/icon placeholder when
 * there is no photo on file yet or the image fails to load.
 *
 * The endpoint serves a 96px thumbnail. `v=thumb96` is a cache-buster, not a
 * parameter the server reads: the old route returned the full-size original
 * with `max-age=86400`, so without a new URL every browser that had already
 * loaded the board would keep serving a megabyte image from its own cache for
 * another day.
 *
 * The photo resolves to the dog's most recent grooming photo, falling back to
 * the `pets.photo_data` column - see shared/petProfilePhoto.ts for why that
 * way round.
 *
 * `version` is for the person who just changed the picture. The route's own
 * cache life is short, but "short" is still long enough to look broken to
 * somebody who has just deleted the wrong dog's photo and is staring at it.
 * Bump this after any change and their browser fetches a new URL at once.
 */
export function PetAvatar({ petId, petName, className = "h-7 w-7", version, zoomable = false }: { petId?: number | null; petName?: string | null; className?: string; version?: number | string; zoomable?: boolean }) {
  const [errored, setErrored] = useState(false);
  /* A dog that had no photo must stop showing the placeholder once one
     is added, so a new version clears the failure from last time. */
  useEffect(() => { setErrored(false); }, [petId, version]);
  if (!petId || errored) {
    return (
      <div className={`${className} rounded-full bg-muted flex items-center justify-center text-xs font-bold text-muted-foreground shrink-0`}>
        {petName?.[0]?.toUpperCase() ?? <Dog className="h-3.5 w-3.5" />}
      </div>
    );
  }
  const thumb = (
    <img
      src={`/api/pets/${petId}/photo?v=thumb96${version ? `&r=${version}` : ""}`}
      loading="lazy"
      decoding="async"
      alt={petName ?? "Pet"}
      className={`${className} rounded-full object-cover shrink-0 bg-muted`}
      onError={() => setErrored(true)}
    />
  );
  if (!zoomable) return thumb;
  return <ZoomablePetPhoto petId={petId} petName={petName} version={version}>{thumb}</ZoomablePetPhoto>;
}

/**
 * The dog's photo, large, on hover with a mouse or on a tap (ticket 0160).
 *
 * Lauren and Megs, 10/12/2026: two look-alike dogs on the Workflow board and
 * no way to tell from a 28px circle which one had come in. Hover is not
 * enough on its own: the front desk is often on a phone, where there is no
 * hover, so a tap opens it too and a second tap (or anywhere else) closes it.
 * The tap does not reach the row underneath, so it never opens the booking.
 *
 * The large picture is the full photo (`size=full`), fetched only when the
 * zoom is first opened, never for every dog on the board.
 */
function ZoomablePetPhoto({ petId, petName, version, children }: { petId: number; petName?: string | null; version?: number | string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [petId, version]);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`Show a larger photo of ${petName ?? "this dog"}`}
          className="shrink-0 rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-zoom-in"
          onPointerEnter={(e) => { if (e.pointerType === "mouse") setOpen(true); }}
          onPointerLeave={(e) => { if (e.pointerType === "mouse") setOpen(false); }}
          onClick={(e) => { e.stopPropagation(); e.preventDefault(); setOpen((o) => !o); }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          {children}
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="right"
        align="start"
        className="w-auto p-1.5"
        onOpenAutoFocus={(e) => e.preventDefault()}
        onClick={(e) => e.stopPropagation()}
      >
        {failed ? (
          <p className="px-3 py-2 text-xs text-muted-foreground">No photo on file</p>
        ) : (
          <img
            src={`/api/pets/${petId}/photo?size=full${version ? `&r=${version}` : ""}`}
            alt={petName ?? "Pet"}
            className="block max-h-72 max-w-72 rounded-md object-contain bg-muted"
            onError={() => setFailed(true)}
          />
        )}
        {petName && <p className="px-1 pt-1 text-center text-xs font-medium">{petName}</p>}
      </PopoverContent>
    </Popover>
  );
}
