import { useState, type ReactNode } from "react";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";

/**
 * Hovering a dog's little photo on the Workflow Board shows it large.
 *
 * Megs, via Lauren 23/12/2026: press the profile picture to make it bigger,
 * so staff can see which dog it is. Andy chose hover, on a computer only:
 * the board's rows are not clickable, and a phone or iPad has no hover, so
 * there it stays the small circle it was.
 *
 * The large image is the full-size photo (`?size=full`), not the 96px
 * thumbnail blown up, which would be a blur. It is requested only once the
 * card opens, so the board itself loads exactly what it did before: one
 * hover, one photo.
 *
 * A dog with no photo has nothing to enlarge, so it gets no card at all.
 */
export function PetPhotoHover({
  petId,
  petName,
  children,
}: {
  petId?: number | null;
  petName?: string | null;
  children: ReactNode;
}) {
  const [failed, setFailed] = useState(false);
  if (!petId) return <>{children}</>;
  return (
    <HoverCard openDelay={200} closeDelay={60}>
      <HoverCardTrigger asChild>
        <div className="cursor-zoom-in" data-testid="pet-photo-hover-trigger">
          {children}
        </div>
      </HoverCardTrigger>
      {!failed && (
        <HoverCardContent side="right" align="start" sideOffset={8} className="w-auto p-1.5">
          <img
            src={`/api/pets/${petId}/photo?size=full`}
            alt={petName ?? "Dog"}
            decoding="async"
            className="block h-64 w-64 rounded-md object-cover bg-muted"
            onError={() => setFailed(true)}
            data-testid="pet-photo-hover-image"
          />
          {petName && <p className="pt-1 text-center text-xs font-medium">{petName}</p>}
        </HoverCardContent>
      )}
    </HoverCard>
  );
}
