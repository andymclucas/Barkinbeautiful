import { useEffect, useState } from "react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { StaffAvatar } from "@/components/StaffAvatar";
import { ONLINE_BOOKING_SERVICE_LABELS, ONLINE_BOOKING_SERVICE_TYPES, type OnlineBookingServiceType } from "@shared/onlineBookingWeightEligibility";
import { staffOnlineForm, staffOnlineUpdate, type StaffOnlineForm, type StaffOnlineRow } from "@shared/staffOnlineSettings";

/**
 * One card per groomer and bather, each with its own online booking switch
 * and settings (Andy, 30/11/2026). The switch saves at once; the other
 * settings save with the card's button. Same fields, and the same
 * staff.update, as the person's profile dialog.
 */
type RosterMember = StaffOnlineRow & { id: number; name: string; role: string | null; colourHex: string | null; photoUrl: string | null };

const ROLE_LABEL: Record<string, string> = { owner: "Owner", manager: "Manager", groomer: "Groomer", bather: "Bather" };

export function StaffOnlineBookingCards() {
  const { data: roster = [], isLoading } = trpc.staff.onlineBookingRoster.useQuery({});
  if (isLoading) return <p className="text-sm text-muted-foreground">Loading the team…</p>;
  if (roster.length === 0) return <p className="text-sm text-muted-foreground">No groomers or bathers yet.</p>;
  const bathers = roster.filter((m) => m.role === "bather");
  const groomers = roster.filter((m) => m.role !== "bather");
  return (
    <section className="space-y-5" data-testid="staff-online-cards">
      <div>
        <h2 className="font-bold">Each person's online booking</h2>
        <p className="text-sm text-muted-foreground mt-0.5">Switch someone on to offer them on the booking page, then set what they take. Blank means no limit.</p>
      </div>
      {[{ title: "Groomers", people: groomers }, { title: "Bathers", people: bathers }].map((g) => g.people.length > 0 && (
        <div key={g.title} className="space-y-3">
          <h3 className="text-sm font-semibold text-muted-foreground">{g.title}</h3>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 items-start">
            {g.people.map((m) => <StaffOnlineCard key={m.id} member={m as RosterMember} />)}
          </div>
        </div>
      ))}
    </section>
  );
}

function StaffOnlineCard({ member }: { member: RosterMember }) {
  const utils = trpc.useUtils();
  const [form, setForm] = useState<StaffOnlineForm>(() => staffOnlineForm(member));
  const [dirty, setDirty] = useState(false);
  useEffect(() => { if (!dirty) setForm(staffOnlineForm(member)); }, [member, dirty]);
  const save = trpc.staff.update.useMutation({
    onSuccess: () => {
      setDirty(false);
      void utils.staff.onlineBookingRoster.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });
  const set = (patch: Partial<StaffOnlineForm>) => { setForm((p) => ({ ...p, ...patch })); setDirty(true); };
  const toggleService = (s: OnlineBookingServiceType, on: boolean) =>
    set({ services: on ? [...form.services, s] : form.services.filter((x) => x !== s) });
  const id = `online-${member.id}`;

  return (
    <div className={`rounded-xl border p-4 space-y-3 ${form.bookable ? "bg-card" : "bg-muted/40"}`} data-testid={`online-card-${member.id}`}>
      <div className="flex items-center gap-3">
        <StaffAvatar photoUrl={member.photoUrl} name={member.name} colourHex={member.colourHex ?? undefined} className="h-10 w-10" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold truncate">{member.name}</p>
          <p className="text-xs text-muted-foreground">{ROLE_LABEL[member.role ?? ""] ?? member.role}{form.bookable ? " · on the booking page" : " · not offered online"}</p>
        </div>
        <Switch
          aria-label={`${member.name} takes online bookings`}
          checked={form.bookable}
          disabled={save.isPending}
          onCheckedChange={(on) => {
            setForm((p) => ({ ...p, bookable: on }));
            save.mutate({ staffId: member.id, onlineBookable: on }, {
              onSuccess: () => toast.success(on ? `${member.name} is on the booking page` : `${member.name} is off the booking page`),
            });
          }}
        />
      </div>

      {form.bookable && (
        <>
          <div>
            <Label className="text-xs">Services online</Label>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {ONLINE_BOOKING_SERVICE_TYPES.filter((s) => s !== "other" && s !== "daycare").map((s) => {
                const on = form.services.includes(s);
                return (
                  <button key={s} type="button" aria-pressed={on} onClick={() => toggleService(s, !on)}
                    className={`rounded-full border px-2.5 py-1 text-xs ${on ? "border-primary bg-primary/10 text-primary font-medium" : "text-muted-foreground"}`}>
                    {ONLINE_BOOKING_SERVICE_LABELS[s]}
                  </button>
                );
              })}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">{form.services.length === 0 ? "None picked: every service is offered." : "Only the picked services are offered."}</p>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div><Label htmlFor={`${id}-day`} className="text-xs">Dogs per day</Label><Input id={`${id}-day`} className="mt-1 h-8" type="number" min="0" max="50" value={form.perDay} onChange={(e) => set({ perDay: e.target.value })} /><p className="mt-0.5 text-[11px] text-muted-foreground">0 = no cap</p></div>
            <div><Label htmlFor={`${id}-slot`} className="text-xs">Dogs per slot</Label><Input id={`${id}-slot`} className="mt-1 h-8" type="number" min="1" max="10" value={form.perSlot} onChange={(e) => set({ perSlot: e.target.value })} /></div>
            <div><Label htmlFor={`${id}-kg`} className="text-xs">Largest dog (kg)</Label><Input id={`${id}-kg`} className="mt-1 h-8" type="number" min="1" max="80" placeholder="No limit" value={form.maxWeightKg} onChange={(e) => set({ maxWeightKg: e.target.value })} /></div>
          </div>
          <div>
            <Label htmlFor={`${id}-times`} className="text-xs">Start times online</Label>
            <Input id={`${id}-times`} className="mt-1 h-8" placeholder="Every time the salon offers" value={form.startTimes} onChange={(e) => set({ startTimes: e.target.value })} />
            <p className="mt-0.5 text-[11px] text-muted-foreground">For example 9:00, 11:00, 13:00.</p>
          </div>
          <div className="flex justify-end">
            <Button size="sm" disabled={!dirty || save.isPending}
              onClick={() => save.mutate({ staffId: member.id, ...staffOnlineUpdate(form) }, { onSuccess: () => toast.success(`${member.name}'s online booking saved`) })}>
              {save.isPending ? "Saving…" : "Save"}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
