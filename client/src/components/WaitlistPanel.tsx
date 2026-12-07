import { useState } from "react";
import { VipMark } from "@/components/VipMark";
import { trpc } from "@/lib/trpc";
import { isPetCurrent } from "@shared/petArchive";
import {
  WaitlistEntryFields, WaitlistDogChoice, EditWaitlistEntry, emptyWaitlistFields, waitlistJoinInput, type WaitlistFields,
  emptyWaitlistNewPerson, waitlistNewClientInput, waitlistNewPersonReady, type WaitlistNewPerson,
} from "@/components/WaitlistEntryFields";
import { Badge } from "@/components/ui/badge";
import { ClientLink, PetLink } from "@/components/RecordLink";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DateField } from "@/components/DateField";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CalendarClock, Check, Dog, Pencil, Plus, Send, Trash2, X, Phone } from "lucide-react";
import { toast } from "sonner";
import { describeWindow } from "@shared/waitlist";

/**
 * The staff side of the waitlist.
 *
 * Three things in one place, because they are one job: a booking gets
 * cancelled, you see who was waiting for a slot like it, you text them,
 * and shortly afterwards you decide who gets it.
 *
 * Claims come first. A client has tapped "yes please" and is waiting on
 * an answer — that is the only part of this with somebody on the other
 * end of it.
 */

const brisbane = (value: string | number | Date, withTime = true) =>
  new Date(value).toLocaleString("en-AU", {
    weekday: "short", day: "numeric", month: "short",
    ...(withTime ? { hour: "numeric", minute: "2-digit" } : {}),
    timeZone: "Australia/Brisbane",
  });

function OfferSlot({ onOffered }: { onOffered: () => void }) {
  const [slot, setSlot] = useState({ date: "", time: "09:30", durationMinutes: "90", staffId: "" });
  const [picked, setPicked] = useState<number[]>([]);

  const groomers = trpc.staff.listOperational.useQuery({});
  const ready = Boolean(slot.date && slot.time);
  // A naive datetime is read as Brisbane by the server, the same as
  // every other booking field in this app.
  const scheduledStart = ready ? `${slot.date}T${slot.time}` : "";

  const matches = trpc.waitlist.matchesForSlot.useQuery(
    {
      scheduledStart: new Date(`${scheduledStart}:00+10:00`),
      staffId: slot.staffId ? Number(slot.staffId) : null,
    },
    { enabled: ready },
  );

  const offer = trpc.waitlist.offer.useMutation({
    onSuccess: (result) => {
      const failed = result.results.filter((r: any) => !r.smsSent);
      if (failed.length === 0) toast.success(`Offered to ${result.offered} on the waitlist`);
      else toast.error(`${result.offered - failed.length} texted, ${failed.length} failed to send`);
      setPicked([]);
      onOffered();
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <div className="rounded-lg border p-3">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <CalendarClock className="h-4 w-4 text-muted-foreground" />A slot has come free
      </h3>
      <div className="@container mt-3"><div className="grid grid-cols-1 gap-3 @sm:grid-cols-2">
        <div>
          <Label className="text-xs">Date</Label>
          <DateField className="mt-1 h-9" value={slot.date}
            onChange={next => { setSlot((s) => ({ ...s, date: next })); setPicked([]); }} />
        </div>
        <div>
          <Label className="text-xs">Time</Label>
          <Input className="mt-1 h-9" type="time" step="900" value={slot.time}
            onChange={(e) => { setSlot((s) => ({ ...s, time: e.target.value })); setPicked([]); }} />
        </div>
        <div>
          <Label className="text-xs">Minutes</Label>
          <Input className="mt-1 h-9" type="number" min="15" step="15" value={slot.durationMinutes}
            onChange={(e) => setSlot((s) => ({ ...s, durationMinutes: e.target.value }))} />
        </div>
        <div>
          <Label className="text-xs">Groomer</Label>
          <Select value={slot.staffId} onValueChange={(v) => { setSlot((s) => ({ ...s, staffId: v })); setPicked([]); }}>
            <SelectTrigger className="mt-1 h-9 w-full"><SelectValue placeholder="Any" /></SelectTrigger>
            <SelectContent>
              {groomers.data?.map((g: any) => (
                <SelectItem key={g.id} value={String(g.id)}>{g.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div></div>

      {!ready ? (
        <p className="mt-3 text-sm text-muted-foreground">Enter the date and time to see who's waiting for it.</p>
      ) : matches.isLoading ? (
        <p className="mt-3 text-sm text-muted-foreground">Checking the waitlist…</p>
      ) : !matches.data?.length ? (
        <p className="mt-3 text-sm text-muted-foreground">Nobody on the waitlist wants that time.</p>
      ) : (
        <>
          <div className="mt-3 space-y-1.5">
            {matches.data.map((m: any) => (
              <label key={m.id} className="flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-violet-600"
                  checked={picked.includes(m.id)}
                  onChange={(e) => setPicked((p) => (e.target.checked ? [...p, m.id] : p.filter((x) => x !== m.id)))}
                />
                <span className="font-medium">{m.clientName}</span>
                <span className="text-muted-foreground">· {m.petName}</span>
                {/* The groomer they asked for, when it is this one. The
                    list is already ranked to put these first. */}
                {m.exactGroomer && <Badge variant="secondary">their groomer</Badge>}
                <span className="ml-auto text-xs text-muted-foreground">
                  waiting since {brisbane(m.createdAt, false)}
                </span>
              </label>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              disabled={picked.length === 0 || offer.isPending}
              onClick={() => offer.mutate({
                entryIds: picked,
                staffId: slot.staffId ? Number(slot.staffId) : null,
                scheduledStart: new Date(`${scheduledStart}:00+10:00`),
                durationMinutes: Math.max(15, Number(slot.durationMinutes) || 90),
              })}
            >
              <Send className="mr-2 h-3.5 w-3.5" />
              {offer.isPending ? "Texting…" : `Text ${picked.length || "no"}${picked.length === 1 ? " client" : " clients"}`}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setPicked(matches.data.map((m: any) => m.id))}>
              Select all {matches.data.length}
            </Button>
            <span className="text-xs text-muted-foreground">
              They're told it's first come — whoever asks still needs confirming.
            </span>
          </div>
        </>
      )}
    </div>
  );
}


/**
 * Putting a client on the list.
 *
 * One search box over clients AND dogs, because the salon thinks in
 * dogs — "Leo's owner" is how the person on the phone is identified,
 * and searchClients already returns a row per pet so picking one picks
 * both at once.
 */
export function AddToWaitlist({ onAdded }: { onAdded: () => void }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [chosen, setChosen] = useState<any>(null);
  const [form, setForm] = useState<WaitlistFields>(emptyWaitlistFields());
  // Every dog of the chosen client, so a household can wait together
  // (Andy, 11/11/2026). The dog searched for starts ticked.
  const [petIds, setPetIds] = useState<number[]>([]);
  const clientPets = trpc.pets.listByClient.useQuery(
    { clientId: chosen?.clientId ?? 0 },
    { enabled: Boolean(chosen?.clientId) },
  );
  const currentPets = ((clientPets.data ?? []) as { id: number; name: string; status?: string | null }[])
    .filter((p) => isPetCurrent(p.status ?? "active"));
  const choose = (row: any) => { setChosen(row); setPetIds(row?.petId ? [row.petId] : []); };
  // Someone not on file yet, usually a new caller (ticket 0148).
  const [newPerson, setNewPerson] = useState<WaitlistNewPerson | null>(null);
  const setPerson = (patch: Partial<WaitlistNewPerson>) => setNewPerson((p) => ({ ...(p ?? emptyWaitlistNewPerson()), ...patch }));
  const startNew = () => {
    // What was typed in the search is usually the caller's name.
    const words = search.trim().split(/\s+/).filter(Boolean);
    setNewPerson({ ...emptyWaitlistNewPerson(), firstName: words[0] ?? "", lastName: words.slice(1).join(" ") });
  };

  const results = trpc.memberships.searchClients.useQuery({ search }, { enabled: search.trim().length >= 2 });
  const groomers = trpc.staff.listOperational.useQuery({});

  const reset = () => {
    setOpen(false); choose(null); setSearch(""); setNewPerson(null);
    setForm(emptyWaitlistFields());
  };
  const join = trpc.waitlist.join.useMutation({
    onSuccess: (r) => {
      toast.success(`${r.petName} added to the waitlist`);
      reset();
      onAdded();
    },
    onError: (e) => toast.error(e.message),
  });
  const joinNew = trpc.waitlist.joinNewClient.useMutation({
    onSuccess: (r) => {
      toast.success(r.alreadyOn ? `${r.petName} is already on the waitlist` : `${r.petName} added to the waitlist`);
      reset();
      onAdded();
    },
    onError: (e) => toast.error(e.message),
  });

  if (!open) {
    return (
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <Plus className="mr-2 h-3.5 w-3.5" />Add someone to the waitlist
      </Button>
    );
  }

  return (
    <div className="rounded-lg border p-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Add to the waitlist</h3>
        <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Close"
          onClick={() => { setOpen(false); choose(null); setNewPerson(null); }}>
          <X className="h-3.5 w-3.5" />
        </Button>
      </div>

      {newPerson ? (
        <div data-testid="waitlist-new-client">
          <p className="mt-2 text-xs text-muted-foreground">
            New client. They and their dog are saved to your clients, or matched to an existing client with the same phone or email.
            <Button variant="link" size="sm" className="h-auto p-0 pl-2 text-xs" onClick={() => setNewPerson(null)}>search instead</Button>
          </p>
          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div><Label className="text-xs" htmlFor="wl-first">First name</Label>
              <Input id="wl-first" className="h-9" value={newPerson.firstName} onChange={(e) => setPerson({ firstName: e.target.value })} /></div>
            <div><Label className="text-xs" htmlFor="wl-last">Last name</Label>
              <Input id="wl-last" className="h-9" value={newPerson.lastName} onChange={(e) => setPerson({ lastName: e.target.value })} /></div>
            <div><Label className="text-xs" htmlFor="wl-phone">Mobile</Label>
              <Input id="wl-phone" className="h-9" type="tel" value={newPerson.phone} onChange={(e) => setPerson({ phone: e.target.value })} /></div>
            <div><Label className="text-xs" htmlFor="wl-email">Email (optional)</Label>
              <Input id="wl-email" className="h-9" type="email" value={newPerson.email} onChange={(e) => setPerson({ email: e.target.value })} /></div>
            <div><Label className="text-xs" htmlFor="wl-dog">Dog's name</Label>
              <Input id="wl-dog" className="h-9" value={newPerson.petName} onChange={(e) => setPerson({ petName: e.target.value })} /></div>
            <div><Label className="text-xs" htmlFor="wl-breed">Breed (optional)</Label>
              <Input id="wl-breed" className="h-9" value={newPerson.breed} onChange={(e) => setPerson({ breed: e.target.value })} /></div>
          </div>
          <div className="mt-3">
            <WaitlistEntryFields value={form} onChange={setForm} />
          </div>
          <Button size="sm" className="mt-3" disabled={joinNew.isPending || !waitlistNewPersonReady(newPerson)}
            onClick={() => joinNew.mutate(waitlistNewClientInput(newPerson, form))}>
            {joinNew.isPending ? "Adding\u2026" : "Add to waitlist"}
          </Button>
        </div>
      ) : !chosen ? (
        <>
          <Input className="mt-2 h-9" value={search} placeholder="Search a client or dog…"
            onChange={(e) => setSearch(e.target.value)} />
          {search.trim().length >= 2 && (
            <div className="mt-2 max-h-40 space-y-1 overflow-y-auto">
              {!results.data?.length ? (
                <p className="text-sm text-muted-foreground">No matches.</p>
              ) : results.data.map((r: any) => (
                <button key={`${r.clientId}-${r.petId}`} type="button"
                  className="flex w-full items-center gap-2 rounded-md border px-3 py-1.5 text-left text-sm hover:bg-muted"
                  onClick={() => choose(r)}>
                  <span className="font-medium">{r.firstName} {r.lastName}</span>
                  <span className="text-muted-foreground">· {r.petName}</span>
                  {r.petBreed && <span className="text-xs text-muted-foreground">({r.petBreed})</span>}
                </button>
              ))}
            </div>
          )}
          <Button variant="link" size="sm" className="mt-1 h-auto p-0 text-xs" onClick={startNew}>
            <Plus className="mr-1 h-3 w-3" />New client, not on file yet
          </Button>
        </>
      ) : (
        <>
          <p className="mt-2 text-sm">
            <span className="font-medium">{chosen.firstName} {chosen.lastName}</span>
            {currentPets.length <= 1 && <span className="text-muted-foreground"> · {chosen.petName}</span>}
            <Button variant="link" size="sm" className="h-auto p-0 pl-2 text-xs"
              onClick={() => choose(null)}>change</Button>
          </p>
          {currentPets.length > 1 && (
            <div className="mt-3">
              <WaitlistDogChoice pets={currentPets} value={petIds} onChange={setPetIds} />
            </div>
          )}
          <div className="mt-3">
            <WaitlistEntryFields value={form} onChange={setForm} />
          </div>
          <Button size="sm" className="mt-3" disabled={join.isPending || petIds.length === 0}
            onClick={() => join.mutate(waitlistJoinInput(chosen.clientId, petIds, form))}>
            {join.isPending ? "Adding\u2026" : "Add to waitlist"}
          </Button>
        </>
      )}
    </div>
  );
}

export function WaitlistPanel() {
  const utils = trpc.useUtils();
  const claims = trpc.waitlist.listClaims.useQuery({});
  const entries = trpc.waitlist.listEntries.useQuery({ status: "active" });
  const [editingId, setEditingId] = useState<number | null>(null);

  const refreshAll = () => {
    utils.waitlist.listClaims.invalidate();
    utils.waitlist.listEntries.invalidate();
    utils.waitlist.matchesForSlot.invalidate();
  };

  const approve = trpc.waitlist.approveClaim.useMutation({
    onSuccess: (r) => {
      toast.success(r.toldOthers > 0
        ? `Booked. ${r.toldOthers} other${r.toldOthers === 1 ? "" : "s"} told it's gone.`
        : "Booked.");
      refreshAll();
    },
    onError: (e) => toast.error(e.message),
  });
  const decline = trpc.waitlist.declineClaim.useMutation({
    onSuccess: () => { toast.success("Declined"); refreshAll(); },
    onError: (e) => toast.error(e.message),
  });
  const remove = trpc.waitlist.remove.useMutation({
    onSuccess: () => { toast.success("Removed from the waitlist"); refreshAll(); },
    onError: (e) => toast.error(e.message),
  });

  return (
    /* No card of its own (Andy, 11/11/2026, "fix alignment issues"): it
       only ever opens inside the calendar's Waitlist dialog, which already
       has the title, so a bordered box headed "Waitlist" inside it was a
       second frame and a second title. The counts stay, as a line. */
    <div className="space-y-4">
      {((claims.data?.length ?? 0) > 0 || (entries.data?.length ?? 0) > 0) && (
        <div className="flex flex-wrap items-center gap-2">
          {(claims.data?.length ?? 0) > 0 && <Badge>{claims.data!.length} waiting on you</Badge>}
          {(entries.data?.length ?? 0) > 0 && (
            <Badge variant="secondary">{entries.data!.length} on the list</Badge>
          )}
        </div>
      )}
        {/* Claims first: somebody has tapped and is waiting on an answer. */}
        {(claims.data?.length ?? 0) > 0 && (
          <div className="space-y-2">
            <h3 className="text-sm font-semibold">Asked for a spot</h3>
            {claims.data!.map((c: any) => (
              <div key={c.offerId} className="flex flex-wrap items-center gap-2 rounded-lg border border-violet-200 bg-violet-50/60 px-3 py-2 text-sm dark:border-violet-900 dark:bg-violet-950/40">
                <Dog className="h-4 w-4 text-muted-foreground" />
                <span className="font-medium">{c.clientName}</span>
                <span className="text-muted-foreground">· {c.petName}</span>
                <span className="text-muted-foreground">· {brisbane(c.scheduledStart)}</span>
                {c.staffName && <Badge variant="secondary">{c.staffName}</Badge>}
                <div className="ml-auto flex gap-1.5">
                  <Button size="sm" className="h-7 text-xs" disabled={approve.isPending}
                    onClick={() => approve.mutate({ offerId: c.offerId })}>
                    <Check className="mr-1 h-3.5 w-3.5" />Give them the spot
                  </Button>
                  <Button variant="outline" size="sm" className="h-7 text-xs" disabled={decline.isPending}
                    onClick={() => decline.mutate({ offerId: c.offerId })}>
                    <X className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}

        <OfferSlot onOffered={refreshAll} />

        <AddToWaitlist onAdded={refreshAll} />

        <div>
          <h3 className="text-sm font-semibold">On the waitlist</h3>
          {entries.isLoading ? (
            // Not "nobody waiting": that is what it said for the second the
            // list took to load, which reads as the list being empty.
            <p className="mt-2 text-sm text-muted-foreground">Loading the waitlist…</p>
          ) : !entries.data?.length ? (
            <p className="mt-2 text-sm text-muted-foreground">Nobody waiting at the moment.</p>
          ) : (
            <div className="mt-2 space-y-1.5">
              {entries.data.map((e: any) => (
                <div key={e.id} className="rounded-lg border">
                <div className="px-3 py-2 text-sm">
                  {/* Lauren, 06/11/2026: "can I also click on the people in
                      the waitlist so can quickly call to come in".

                      The query already returned clientId and clientPhone —
                      the row simply printed neither. So a slot coming free
                      meant reading a name off this dialog, closing it,
                      searching for the client and opening their record, for
                      something the salon does standing at the bench with a
                      gap in front of them.

                      Also what Andy asked for on 28/10/2026 — "make all
                      client names clickable across the whole platform
                      regardless of the screen they're on, same with dogs".
                      This screen was missed. */}
                  {/* Name and dog on top with the actions pinned top-right, the
                      details underneath — so Edit and Remove sit in the same
                      place on every row however long the details run. */}
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1 leading-7">
                      <ClientLink clientId={e.clientId} className="font-medium">{e.clientName}</ClientLink>
                      {/* VIP on every member (Andy, 12/11/2026). */}
                      {e.clientIsVip && <VipMark className="ml-1.5" />}
                      <span className="text-muted-foreground"> · <PetLink clientId={e.clientId} petId={e.petId}>{e.petName}</PetLink></span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <Button variant="ghost" size="icon" className="h-7 w-7" aria-label={`Edit ${e.clientName}'s waitlist entry`}
                    aria-expanded={editingId === e.id}
                    onClick={() => setEditingId(editingId === e.id ? null : e.id)}>
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                      <Button variant="ghost" size="icon" className="h-7 w-7" aria-label={`Remove ${e.clientName}`}
                    disabled={remove.isPending} onClick={() => remove.mutate({ entryId: e.id })}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                    </div>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
                  {e.clientPhone ? (
                    <a
                      href={`tel:${String(e.clientPhone).replace(/\s/g, "")}`}
                      className="flex w-fit items-center gap-1 text-xs text-muted-foreground hover:text-primary"
                      /* The whole point is the salon is on a phone or an
                         iPad on the floor, where this opens the dialer. */
                      aria-label={`Call ${e.clientName} on ${e.clientPhone}`}
                    >
                      <Phone className="h-3 w-3" /> {e.clientPhone}
                    </a>
                  ) : (
                    /* Said out loud rather than left blank: "no number" is
                       why you cannot ring them, and a gap looks like a bug. */
                    <span className="text-xs italic text-muted-foreground">no number on file</span>
                  )}
                  <Badge variant="outline">{describeWindow(e)}</Badge>
                  {e.preferredStaffName && <Badge variant="secondary">{e.preferredStaffName}</Badge>}
                  {e.note && <span className="text-xs italic text-muted-foreground">"{e.note}"</span>}
                  <span className="text-muted-foreground">
                    since {brisbane(e.createdAt, false)}
                  </span>
                  </div>
                </div>
                {editingId === e.id && (
                  <div className="border-t px-3 py-3">
                    <EditEntryInPanel
                      entry={e}
                      otherWaitingPetIds={entries.data.filter((x: any) => x.id !== e.id).flatMap((x: any) => x.petIds ?? [x.petId])}
                      onSaved={() => { setEditingId(null); refreshAll(); }}
                    />
                  </div>
                )}
                </div>
              ))}
            </div>
          )}
        </div>
    </div>
  );
}


/** The edit form inside the panel, with the client's dogs loaded for it. */
function EditEntryInPanel({
  entry, otherWaitingPetIds, onSaved,
}: {
  entry: any;
  otherWaitingPetIds: number[];
  onSaved: () => void;
}) {
  const clientPets = trpc.pets.listByClient.useQuery({ clientId: entry.clientId });
  const mine: number[] = entry.petIds ?? [entry.petId];
  // Current dogs only, and never one already waiting on another entry.
  const pets = ((clientPets.data ?? []) as { id: number; name: string; status?: string | null }[])
    .filter((p) => isPetCurrent(p.status ?? "active"))
    .filter((p) => mine.includes(p.id) || !otherWaitingPetIds.includes(p.id));
  if (clientPets.isLoading) return <p className="text-sm text-muted-foreground">Loading…</p>;
  return (
    <EditWaitlistEntry
      entry={{
        id: entry.id,
        petName: entry.petName,
        petIds: mine,
        earliestDate: entry.earliestDate,
        latestDate: entry.latestDate,
        timeOfDay: entry.timeOfDay,
        preferredStaffId: entry.preferredStaffId ?? null,
        note: entry.note ?? null,
      }}
      pets={pets}
      onSaved={onSaved}
    />
  );
}
