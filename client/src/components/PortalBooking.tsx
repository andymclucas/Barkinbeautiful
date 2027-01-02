import { useEffect, useMemo, useState, type ReactNode } from "react";
import { NEXT_AVAILABLE_SEARCH_LABEL } from "@shared/portalNextAvailable";
import { readBookingTouch } from "@/lib/bookingTouch";
import { toast } from "sonner";
import { CalendarClock, CalendarPlus, Sparkles } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DateField } from "@/components/DateField";
import { getActiveTimeZone } from "@/lib/timezone";
import { brisbaneDateKey } from "@shared/localDateTime";
import { MEMBER_EXTRAS_MESSAGE, memberExtrasNote, needsPriceTerms, PLAN_NOT_USABLE_MESSAGE, portalExtraPrice, WEIGHT_PRICE_TERMS, WEIGHT_PRICE_TERMS_AGREE } from "@shared/portalSelfBooking";
import { portalBookingTotal } from "@shared/portalFamilyPlacement";
import { depositRequired } from "@shared/onlineBookingDeposit";
import { OnlineBookingTerms } from "@/components/OnlineBookingTerms";

/**
 * Booking from the client portal, and extras on a booking already made.
 *
 * Andy, 24/11/2026: clients book their own dogs and add extras themselves,
 * only into a groomer's free time, no drop-off within 30 minutes of another. A
 * member's dog books its plan's groom and nothing else. The server decides
 * all of it (clientPortal.bookingOptions / bookingSlots / createBooking /
 * addExtras); this screen only shows what it is told.
 */

const money = (v: string | null | undefined) => (v === null || v === undefined ? null : `$${Number(v).toFixed(2)}`);

/**
 * The bar along the bottom of a portal booking: the total in large type and
 * the button beside it, staying in view while the extras list scrolls
 * (Andy, 03/12/2026: "make a section at the bottom similar to the normal
 * appt card that has the total in bigger text with the 'Book Now'
 * button"). Modelled on the staff appointment card's footer.
 */
function TotalBar({ label, amount, note, top, children }: { label: string; amount: string | null; note?: string; top?: ReactNode; children: ReactNode }) {
  return (
    <div className="sticky -bottom-6 z-10 -mx-6 -mb-6 mt-2 flex flex-wrap items-center justify-between gap-3 border-t bg-background px-6 py-4" data-testid="total-bar">
      {top && <div className="w-full">{top}</div>}
      <div className="min-w-0">
        <p className="text-sm text-muted-foreground">{label}</p>
        <p className="text-2xl font-bold leading-tight tabular-nums">{amount ?? "Price on the day"}</p>
        {note && <p className="text-xs text-muted-foreground">{note}</p>}
      </div>
      <div className="flex items-center gap-2">{children}</div>
    </div>
  );
}
const timeOf = (v: Date | string) => new Date(v).toLocaleTimeString("en-AU", { timeZone: getActiveTimeZone(), hour: "numeric", minute: "2-digit" });
const dayOf = (v: Date | string) => new Date(v).toLocaleDateString("en-AU", { timeZone: getActiveTimeZone(), weekday: "long", day: "numeric", month: "long" });

/** Days from today in the salon's calendar, as YYYY-MM-DD. */
function dayKeyFromToday(days: number): string {
  return brisbaneDateKey(new Date(Date.now() + days * 86_400_000));
}

export function PortalBookCard({ token, readOnly, onBook }: { token?: string; readOnly?: boolean; onBook: () => void }) {
  const options = trpc.clientPortal.bookingOptions.useQuery({ token }, { enabled: !readOnly });
  if (readOnly || !options.data?.enabled || options.data.pets.length === 0) return null;
  return (
    <Card className="border-primary/30 bg-primary/5">
      <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground">
            <CalendarPlus className="h-6 w-6" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="text-lg font-bold">Book an appointment</h2>
            <p className="text-sm text-muted-foreground">Pick a day and time that suits you. Your booking is a request until one of our team approves it.</p>
          </div>
        </div>
        <Button size="lg" className="text-base font-bold" onClick={onBook}>Book now</Button>
      </CardContent>
    </Card>
  );
}

/**
 * One dog or several (ticket 0111, Lauren 30/11/2026: "It won't let me
 * select both dogs"). Each dog picks its own service; they are all dropped
 * off at the chosen time and the server places them (Andy, 01/12/2026,
 * "whichever fits"). Extras are offered for a single dog only; with
 * several they are added per dog afterwards from the upcoming booking.
 */
export function PortalBookingDialog({ token, open, onClose, onBooked }: { token?: string; open: boolean; onClose: () => void; onBooked: () => void }) {
  const options = trpc.clientPortal.bookingOptions.useQuery({ token }, { enabled: open });
  const [petIds, setPetIds] = useState<number[]>([]);
  const [services, setServices] = useState<Record<number, string>>({});
  const [staffId, setStaffId] = useState("any");
  const [date, setDate] = useState("");
  const [slot, setSlot] = useState("");
  const [addOnIds, setAddOnIds] = useState<number[]>([]);
  const [notes, setNotes] = useState("");
  const [agreed, setAgreed] = useState(false);

  useEffect(() => {
    if (!open) return;
    setPetIds([]); setServices({}); setStaffId("any"); setDate(""); setSlot(""); setAddOnIds([]); setNotes(""); setAgreed(false);
  }, [open]);

  const data = options.data;
  const chosen = useMemo(() => petIds.map((id) => {
    const pet = data?.pets.find((p) => p.id === id) ?? null;
    const petServices = data?.services.find((s) => s.petId === id)?.services ?? [];
    const member = pet?.planState === "covered";
    // A member's dog has one service, its plan's; it is chosen for them.
    const serviceType = member ? (petServices[0]?.serviceType ?? "") : (services[id] ?? "");
    const service = petServices.find((s) => s.serviceType === serviceType);
    const blocked = !pet || pet.planState === "on_plan_not_usable" || petServices.length === 0;
    return { id, pet, petServices, member, serviceType, service, blocked };
  }).filter((d) => d.pet !== null), [petIds, services, data]);

  const several = chosen.length > 1;
  const ready = chosen.length > 0 && chosen.every((d) => !d.blocked && d.serviceType);
  const dogsInput = ready ? chosen.map((d) => ({ petId: d.id, serviceType: d.serviceType })) : [];
  const staffInput = staffId === "any" ? null : Number(staffId);

  const toggleDog = (id: number) => {
    setPetIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
    setSlot("");
    setAddOnIds([]);
  };
  const chooseService = (id: number, serviceType: string) => {
    setServices((prev) => ({ ...prev, [id]: serviceType }));
    setSlot("");
  };

  const slots = trpc.clientPortal.bookingSlots.useQuery(
    { token, dogs: dogsInput, staffId: staffInput, date },
    { enabled: open && ready && !!date },
  );
  const utils = trpc.useUtils();
  const [findingNext, setFindingNext] = useState(false);
  /** Jump to the first free time, so the client need not hunt for a day. */
  const findNextAvailable = async () => {
    if (!ready) return;
    setFindingNext(true);
    try {
      const next = await utils.clientPortal.bookingNextAvailable.fetch({ token, dogs: dogsInput, staffId: staffInput });
      if (!next) {
        toast.error(`No free times in the next ${NEXT_AVAILABLE_SEARCH_LABEL}. Please contact the salon.`);
        return;
      }
      setDate(next.date);
      setSlot(new Date(next.scheduledStart).toISOString());
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't look for a time. Please try again.");
    } finally {
      setFindingNext(false);
    }
  };
  const create = trpc.clientPortal.createBooking.useMutation({
    onSuccess: (r) => {
      // Andy, 27/11/2026: the client must be told it is tentative until approved.
      const what = (r.dogCount ?? 1) > 1 ? "booking request for your dogs" : "booking request";
      toast.success(`Thank you for your ${what} for ${dayOf(r.scheduledStart)} at ${timeOf(r.scheduledStart)}. It is tentative until one of our team approves it.`, { duration: 12000 });
      if (r.extrasNotAdded?.length) toast.error(`We couldn't add ${r.extrasNotAdded.join(", ")}. Please let us know and we'll add it.`);
      // Ticket 0201: a deposit with no card on file: save one on Stripe now.
      if (r.deposit?.cardSetupUrl) { window.location.assign(r.deposit.cardSetupUrl); return; }
      if (r.deposit?.required && r.deposit.cardOnFile) toast.message("The $50 deposit goes on your saved card when we confirm the booking.", { duration: 12000 });
      onBooked();
      onClose();
    },
    onError: (e) => toast.error(e.message),
  });

  /* The extras as this dog pays for them: list price, or $0 for a member
     on Platinum or Diamond (ticket 0128). The server prices them the same
     way from the dog's plan, whatever this screen shows. */
  const soloPet = !several ? chosen[0]?.pet : undefined;
  const pricedAddOns = useMemo(
    () => (data?.addOns ?? []).map((a) => (soloPet ? { ...a, price: portalExtraPrice(a.price, soloPet) } : a)),
    [data?.addOns, soloPet],
  );
  const extras = useMemo(() => pricedAddOns.filter((a) => addOnIds.includes(a.id)), [pricedAddOns, addOnIds]);
  const extrasTotal = extras.reduce((sum, a) => sum + Number(a.price), 0);
  const total = portalBookingTotal(chosen.map((d) => ({ price: d.service?.price ?? null, member: d.member })), several ? [] : extras);
  const allMembers = chosen.length > 0 && chosen.every((d) => d.member);
  // A priced booking needs the weight-and-price terms ticked (Andy, 01/12/2026).
  const termsNeeded = needsPriceTerms(chosen);
  // Ticket 0201: a member.s covered groom counts as nothing towards the $100.
  const depositDue = depositRequired(chosen.map((d) => ({ price: d.member ? 0 : d.service?.price ?? null })));

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader><DialogTitle>Book an appointment</DialogTitle></DialogHeader>
        {!data ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Loading…</p>
        ) : (
          <div className="space-y-4 py-1">
            <div className="space-y-1.5">
              <Label>{data.pets.length > 1 ? "Which dogs? Pick one or more" : "Which dog?"}</Label>
              <div className="flex flex-wrap gap-2">
                {data.pets.map((p) => (
                  <Button key={p.id} type="button" variant={petIds.includes(p.id) ? "default" : "outline"} aria-pressed={petIds.includes(p.id)}
                    onClick={() => toggleDog(p.id)}>
                    {p.name}
                  </Button>
                ))}
              </div>
              {several && <p className="text-xs text-muted-foreground">All your dogs are dropped off together at the time you choose.</p>}
            </div>

            {chosen.map((d) => (
              <div key={d.id} className="space-y-1.5" data-testid={`dog-${d.id}`}>
                {d.pet!.planState === "on_plan_not_usable" ? (
                  <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">{several ? `${d.pet!.name}: ` : ""}{PLAN_NOT_USABLE_MESSAGE}</p>
                ) : d.petServices.length === 0 ? (
                  <p className="rounded-md border p-3 text-sm text-muted-foreground">We need {d.pet!.name}&rsquo;s size before booking online. Please contact the salon.</p>
                ) : (
                  <>
                    <Label>{several ? `Service for ${d.pet!.name}` : "Service"}</Label>
                    {d.member ? (
                      <div className="rounded-md border bg-muted/40 p-3 text-sm">
                        <p className="font-medium">{d.service?.label ?? "Membership groom"} · included in your membership</p>
                        <p className="mt-1 text-muted-foreground">{memberExtrasNote(d.pet!.membershipTier)}</p>
                      </div>
                    ) : (
                      <div className="grid gap-2">
                        {d.petServices.map((s) => (
                          <button key={s.serviceType} type="button" aria-pressed={d.serviceType === s.serviceType}
                            onClick={() => chooseService(d.id, s.serviceType)}
                            className={`flex items-center justify-between rounded-md border px-3 py-2 text-left text-sm ${d.serviceType === s.serviceType ? "border-primary bg-primary/10" : "hover:bg-accent"}`}>
                            <span className="font-medium">{s.label}</span>
                            <span className="text-muted-foreground">{money(s.price) ?? "Price on the day"}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            ))}

            {ready && (
              <>
                {/* Buttons, like the dogs, services and times, rather than a
                    dropdown (ticket 0140, Lauren 04/12/2026: "you cant select
                    any groomer through the portal" — a client on her phone
                    could not change it). Every choice is on screen and one
                    tap picks it. */}
                <div className="space-y-1.5">
                  <Label>Groomer</Label>
                  <div className="flex flex-wrap gap-2" role="group" aria-label="Groomer">
                    {[{ id: "any", name: "No preference" }, ...data.groomers.map((g) => ({ id: String(g.id), name: g.name }))].map((g) => (
                      <Button key={g.id} type="button" size="sm" variant={staffId === g.id ? "default" : "outline"} aria-pressed={staffId === g.id}
                        onClick={() => { setStaffId(g.id); setSlot(""); }}>
                        {g.name}
                      </Button>
                    ))}
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label>Date</Label>
                    <DateField value={date} min={dayKeyFromToday(1)} max={dayKeyFromToday(90)} onChange={(next) => { setDate(next); setSlot(""); }} />
                  </div>
                </div>
                <Button type="button" variant="outline" className="w-full gap-2" disabled={findingNext} onClick={findNextAvailable}>
                  <CalendarClock className="h-4 w-4" aria-hidden="true" />
                  {findingNext ? "Finding the next free time…" : "Book next available"}
                </Button>

                {date && (
                  <div className="space-y-1.5">
                    <Label>{several ? "Available drop-off times" : "Available times"}</Label>
                    {slots.isLoading ? (
                      <p className="text-sm text-muted-foreground">Checking availability…</p>
                    ) : slots.data && slots.data.length > 0 ? (
                      <div className="grid grid-cols-3 gap-2">
                        {slots.data.map((s) => {
                          const iso = new Date(s.scheduledStart).toISOString();
                          return (
                            <button key={iso} type="button" aria-pressed={slot === iso} onClick={() => setSlot(iso)}
                              className={`rounded-md border px-2 py-1.5 text-sm ${slot === iso ? "border-primary bg-primary text-primary-foreground" : "hover:bg-accent"}`}>
                              {timeOf(s.scheduledStart)}
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="text-sm text-muted-foreground">No times free that day{several ? " for all your dogs" : ""}. Try another date, or contact the salon.</p>
                    )}
                  </div>
                )}

                {!several && data.addOns.length > 0 && (
                  <ExtrasPicker addOns={pricedAddOns} selected={addOnIds} onChange={setAddOnIds} />
                )}
                {several && data.addOns.length > 0 && (
                  <p className="text-xs text-muted-foreground">You can add extras to each dog once the booking is made.</p>
                )}

                <div className="space-y-1.5">
                  <Label htmlFor="pb-notes">Anything we should know? (optional)</Label>
                  <Textarea id="pb-notes" rows={2} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />
                </div>

                {slot && (
                  <div className="rounded-md border bg-muted/40 p-3 text-sm" data-testid="booking-summary">
                    {chosen.map((d) => (
                      <p key={d.id} className="font-medium">{d.pet!.name} · {d.service?.label}{d.member ? " · included" : ""}</p>
                    ))}
                    <p className="text-muted-foreground">{several ? "Drop off" : ""}{several ? " " : ""}{dayOf(slot)} at {timeOf(slot)}</p>
                    {!several && extras.length > 0 && <p className="text-muted-foreground">Extras: {extras.map((a) => a.name).join(", ")}</p>}
                  </div>
                )}

                {slot && <OnlineBookingTerms depositRequired={depositDue} />}
                {slot && termsNeeded && (
                  <div className="rounded-md border p-3 text-sm" data-testid="price-terms">
                    <p className="text-muted-foreground">{WEIGHT_PRICE_TERMS}</p>
                  </div>
                )}
              </>
            )}
          </div>
        )}
        <TotalBar
          /* The tick box sits beside Book now, not at the foot of the form
             (ticket 0139, Lauren 04/12/2026: a client "couldn't complete a
             booking through the portal. It wouldn't let her select the last
             button" - the box was below the fold on her phone, and nothing
             said why Book now was grey). */
          top={slot && termsNeeded ? (
            <label className="flex items-start gap-2 text-sm" data-testid="price-terms-agree">
              <input type="checkbox" className="mt-0.5 h-4 w-4" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
              <span>{WEIGHT_PRICE_TERMS_AGREE}{!agreed && <span className="block text-xs text-muted-foreground">Tick this to book.</span>}</span>
            </label>
          ) : undefined}
          label="Estimated total"
          amount={chosen.length === 0 ? money("0") : allMembers && extrasTotal === 0 ? "Included" : total !== null ? money(total.toFixed(2)) : null}
          note={allMembers && extrasTotal > 0 ? "Groom included in your membership" : undefined}
        >
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button
            size="lg"
            disabled={!ready || !slot || create.isPending || (termsNeeded && !agreed)}
            onClick={() => ready && create.mutate({ token, dogs: dogsInput, staffId: staffInput, scheduledStart: new Date(slot), addOnIds: several ? [] : addOnIds, notes: notes.trim() || undefined, touch: readBookingTouch(), acceptedPriceTerms: termsNeeded ? agreed : undefined })}
          >
            {create.isPending ? "Booking…" : several ? `Book ${chosen.length} dogs` : "Book now"}
          </Button>
        </TotalBar>
      </DialogContent>
    </Dialog>
  );
}

function ExtrasPicker({ addOns, selected, onChange }: {
  addOns: { id: number; name: string; description: string | null; price: string }[];
  selected: number[];
  onChange: (ids: number[]) => void;
}) {
  const toggle = (id: number) => onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  return (
    <fieldset className="space-y-1.5">
      <legend className="text-sm font-medium">Extras (optional)</legend>
      <div className="grid gap-2">
        {addOns.map((a) => (
          <label key={a.id} className="flex cursor-pointer items-start justify-between gap-3 rounded-md border px-3 py-2 text-sm hover:bg-accent">
            <span className="flex items-start gap-2">
              <input type="checkbox" className="mt-0.5 h-4 w-4" checked={selected.includes(a.id)} onChange={() => toggle(a.id)} />
              <span>
                <span className="font-medium">{a.name}</span>
                {a.description && <span className="block text-xs text-muted-foreground">{a.description}</span>}
              </span>
            </span>
            <span className="shrink-0 text-muted-foreground">{money(a.price)}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Extras onto a booking already made. A member's too, since ticket 0128. */
export function PortalAddExtrasDialog({ token, appointment, onClose, onAdded }: {
  token?: string;
  appointment: { id: number; petId: number; petName: string; addOns?: { name: string; quantity: number }[] } | null;
  onClose: () => void;
  onAdded: () => void;
}) {
  // What is already on the booking, so adding the same extra again does
  // not read as "it wouldn't add it" (fix desk 0185).
  const alreadyOn = (appointment?.addOns ?? []).map((a) => a.name).join(", ");
  const options = trpc.clientPortal.bookingOptions.useQuery({ token }, { enabled: !!appointment });
  const [selected, setSelected] = useState<number[]>([]);
  useEffect(() => { setSelected([]); }, [appointment?.id]);
  const add = trpc.clientPortal.addExtras.useMutation({
    onSuccess: (r) => { toast.success(r.added.length ? `Added: ${r.added.join(", ")}` : "Those extras were already on the booking."); onAdded(); onClose(); },
    onError: (e) => toast.error(e.message),
  });
  const pet = options.data?.pets.find((p) => p.id === appointment?.petId);
  // Only a plan that can't be used online still sends the client to the salon.
  const memberDog = pet?.planState === "on_plan_not_usable";
  const pricedAddOns = (options.data?.addOns ?? []).map((a) => (pet ? { ...a, price: portalExtraPrice(a.price, pet) } : a));
  return (
    <Dialog open={!!appointment} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader><DialogTitle className="flex items-center gap-2"><Sparkles className="h-5 w-5 text-primary" />Add extras for {appointment?.petName}</DialogTitle></DialogHeader>
        {!options.data ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Loading…</p>
        ) : memberDog ? (
          <p className="text-sm text-muted-foreground">{MEMBER_EXTRAS_MESSAGE}</p>
        ) : options.data.addOns.length === 0 ? (
          <p className="text-sm text-muted-foreground">There are no extras to add online. Please contact the salon.</p>
        ) : (
          <>
            {alreadyOn && <p className="text-sm text-muted-foreground" data-testid="portal-extras-already-on">Already on this booking: {alreadyOn}</p>}
            {pet?.planState === "covered" && <p className="text-sm text-muted-foreground">{memberExtrasNote(pet.membershipTier)}</p>}
            <ExtrasPicker addOns={pricedAddOns} selected={selected} onChange={setSelected} />
          </>
        )}
        {memberDog || !options.data || options.data.addOns.length === 0 ? (
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>Close</Button>
          </DialogFooter>
        ) : (
          <TotalBar label="Extras total" amount={money(pricedAddOns.filter((a) => selected.includes(a.id)).reduce((sum, a) => sum + Number(a.price), 0).toFixed(2))}>
            <Button variant="outline" onClick={onClose}>Close</Button>
            <Button size="lg" disabled={selected.length === 0 || add.isPending} onClick={() => appointment && add.mutate({ token, appointmentId: appointment.id, addOnIds: selected })}>
              {add.isPending ? "Adding…" : "Add extras"}
            </Button>
          </TotalBar>
        )}
      </DialogContent>
    </Dialog>
  );
}
