import { useMemo } from "react";
import { trpc } from "@/lib/trpc";
import { groomPriceOptions, type PriceOption } from "@shared/groomPricing";
import { cadenceTierChoices } from "@shared/priceTierChoice";
import type { DogSizeBand } from "@shared/dogSizeBand";

const money = (v: string) => `$${Number(v).toFixed(2)}`;

/**
 * The three rates for this dog's size, as buttons under the price box.
 *
 * Plain props, no tRPC, so it renders in a test. Tapping one fills the box;
 * nothing is saved until staff press Save Changes.
 */
export function PriceTierPicker({
  options,
  price,
  onPick,
  label,
}: {
  options: readonly PriceOption[];
  price: string | null | undefined;
  onPick: (price: string) => void;
  label?: string;
}) {
  if (options.length === 0) return null;
  const choices = cadenceTierChoices(options, price);
  return (
    <div className="seg-track seg-grid" role="group" aria-label={label ?? "Rate"} data-testid="edit-price-tiers">
      {choices.map((choice) => (
        <button
          key={choice.tier}
          type="button"
          // No row for this tier: shown dead, not hidden, so a gap reads as
          // "we don't price that" rather than a missing button.
          disabled={choice.priceAud === null}
          aria-pressed={choice.selected}
          onClick={() => choice.priceAud && onPick(Number(choice.priceAud).toFixed(2))}
          className="seg-option text-[12px]"
        >
          {choice.cadence}
          <span className={`seg-price tabular-nums ${choice.selected ? "" : "text-muted-foreground"}`}>
            {choice.priceAud === null ? "—" : money(choice.priceAud)}
          </span>
        </button>
      ))}
    </div>
  );
}

/**
 * Ticket 0138 (Lauren, 04/12/2026): on the Edit appointment card, a choice
 * of 6-weekly, 8-weekly and casual pricing for the dog's weight group,
 * beside the price box — the booking form has had it since 04/11, the edit
 * card never did. Uses the same operational price-list queries the booking
 * form uses, so nobody sees a price they could not already see there.
 *
 * Needs the dog's size: with no band every size's rows would come back and
 * the "6-weekly" figure would be a guess, so it says so instead.
 */
export function EditPriceTiers({
  clientId,
  petId,
  serviceType,
  price,
  onPick,
  label,
}: {
  clientId: number;
  petId: number;
  serviceType: string;
  price: string | null | undefined;
  onPick: (price: string) => void;
  label?: string;
}) {
  const catalogueQuery = trpc.bookingPricing.catalogue.useQuery({}, { staleTime: 5 * 60 * 1000 });
  const contextQuery = trpc.bookingPricing.context.useQuery(
    { clientId, petIds: [petId] },
    { enabled: clientId > 0 && petId > 0 },
  );
  const band = (contextQuery.data?.pets.find((p) => p.petId === petId)?.sizeBand ?? null) as DogSizeBand | null;
  const options = useMemo(
    () => (band ? groomPriceOptions({ serviceType, sizeBand: band, catalogue: catalogueQuery.data ?? [] }) : []),
    [band, serviceType, catalogueQuery.data],
  );
  if (!contextQuery.data || !catalogueQuery.data) return null;
  if (!band) {
    return <p className="text-[11px] text-muted-foreground">No size on file for this dog, so no rates to pick from.</p>;
  }
  return <PriceTierPicker options={options} price={price} onPick={onPick} label={label} />;
}
