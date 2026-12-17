import { useMemo, useState } from "react";
import { Banknote, CreditCard, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { ApplyDiscountDialog } from "@/components/ApplyDiscountDialog";
import { CardEntryDialog } from "@/components/CardEntryDialog";
import { describeDiscount } from "@shared/appointmentDiscount";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
  methodChargesCard,
  splitEvenly,
  validatePaymentAmount,
  type PaymentMethod,
} from "@shared/splitPayments";
import {
  allocateAcrossDogs,
  describeAllocation,
  totalOutstanding,
  prefilledAmount,
} from "@shared/payAcrossDogs";
import {
  cashTender,
  describeChange,
  describeHandBack,
  describeTender,
  acceptsOverTender,
  handBackFor,
  type HandBack,
} from "@shared/cashTendered";

/** Sentinel for the "every dog on this booking" option in the picker. */
const ALL_DOGS = -1;

/**
 * A charge that has been asked for and not yet confirmed.
 *
 * Deliberately a snapshot of the amount, the dogs and the allocation
 * split as they stood when somebody pressed charge — not a pointer at
 * the live inputs, which sit beside the prompt and can be edited while
 * it is open. `amount` and `who` are here so the prompt can say what it
 * is about to do; a confirm for a real card charge that prints no
 * figure is not a confirm.
 */
type PendingCharge = {
  allocations: Array<{ appointmentId: number; amount: string }>;
  /** Already formatted, e.g. "$290.00". */
  amount: string;
  /** Whose groom, e.g. "Agnes + Shirley". */
  who: string;
};

/**
 * Taking the money for a booking, in as many transactions as it takes.
 *
 * The three things the counter actually does - part cash part card, one dog
 * each, deposit then balance - are all the same operation here: add a row
 * against one dog. A multi-dog booking already has a row per dog with its
 * own price, so "Alfie's owner pays for Alfie" needs no special case.
 *
 * The amount is validated here for a fast answer and again on the server,
 * which is the one that counts: two staff on two iPads can be on the same
 * booking, and the second must not be able to overpay it.
 */

const money = (n: number) => `$${n.toFixed(2)}`;

const STATUS_STYLE: Record<string, string> = {
  paid: "bg-emerald-100 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300",
  partial:
    "bg-amber-100 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300",
  unpaid: "bg-muted text-muted-foreground",
};

export function SplitPaymentPanel({
  appointmentId,
}: {
  appointmentId: number;
}) {
  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.payments.forBooking.useQuery({
    appointmentId,
  });

  const [target, setTarget] = useState<number | null>(null);
  /**
   * What the staff member typed, and whether they have typed at all.
   *
   * Andy, 23/10/2026: "don't need to fill in the total - it should auto
   * populate to take the payment." So the box shows the balance until
   * somebody edits it, and shows exactly what they typed afterwards —
   * including an empty box, which must stay empty rather than springing
   * back to the balance while they are mid-edit.
   *
   * Two pieces of state rather than one because "" is a real value a
   * person can choose. A single string cannot tell "untouched" from
   * "deliberately cleared", and conflating them makes the field refill
   * itself under the cursor.
   */
  /**
   * What this client has already paid in, sitting unspent.
   *
   * Lauren, 28/10/2026: Sweety and Benji's dad handed over $800 cash
   * to pre-pay his baths, and holds $840 on the account — "would like
   * to show their store credit count visible in their invoicing area".
   * The balance existed and was only visible on the client record, so
   * the one place it decides whether to ask for money did not show it.
   *
   * Every dog on a booking belongs to the same client, so the first
   * one names the account.
   */
  const clientId = data?.appointments?.[0]?.clientId ?? null;
  /*
   * Not asked for on a restricted staff login. storeCredit.getBalance is
   * an owner-level read and refuses them, and a refused query raises the
   * app-wide "Store credit could not be loaded" toast. This panel now
   * also sits in the board's "Mark as Out?" dialog, which groomers and
   * bathers open for every dog, so the question is simply not put.
   * Whether the floor should see a client's balance is a separate
   * decision; until it is made they see the panel without the chip.
   */
  const { user } = useAuth();
  const mayReadStoreCredit = Boolean(user) && user?.role !== "staff";
  const { data: credit } = trpc.storeCredit.getBalance.useQuery(
    { clientId: clientId as number },
    { enabled: clientId != null && mayReadStoreCredit }
  );
  const creditBalance = Number(credit?.balance ?? 0);

  const [typedAmount, setTypedAmount] = useState("");
  const [amountEdited, setAmountEdited] = useState(false);
  const [method, setMethod] = useState<PaymentMethod>("eftpos");
  const [note, setNote] = useState("");

  /**
   * Change owed to somebody who is still standing there.
   *
   * Lauren, 10/11/2026: "I put in $300 cash, take payment... it doesnt
   * work out change to give back." It did — and then cleared the amount
   * box, which is what "Change $34.00" was computed from, so the number
   * disappeared at the exact moment the drawer opened.
   *
   * Kept as its own fact so it survives the payment that produced it,
   * and dismissed by a person rather than by a refetch.
   */
  const [handBack, setHandBack] = useState<HandBack | null>(null);

  /** Typing, or tapping a quick amount, takes the field off the balance. */
  const setAmount = (value: string) => {
    setAmountEdited(true);
    setTypedAmount(value);
    // A new amount means a new sale. Change from the last one must never
    // be left sitting over it.
    setHandBack(null);
  };
  /** Back onto the balance — after a payment lands, or the target changes. */
  const resetAmount = () => {
    setAmountEdited(false);
    setTypedAmount("");
  };

  /**
   * Nothing chosen yet means nobody has touched the picker, so choose the
   * thing the counter actually does: a household with two dogs pays once,
   * with one card. It used to fall through to the FIRST dog, which is how
   * Lauren got "It says one dogs name that's all" — the control looked
   * like it was for Agnes, and typing the $290 total was rejected against
   * Agnes's $145.
   *
   * A single-dog booking has no "All dogs" option and no picker at all, so
   * it still falls through to that one dog.
   */
  const multiDog = (data?.appointments.length ?? 0) > 1;
  const effectiveTarget = target ?? (multiDog ? ALL_DOGS : null);
  const selectedId =
    effectiveTarget ?? data?.appointments[0]?.appointmentId ?? appointmentId;
  const selected = useMemo(
    () => data?.appointments.find(a => a.appointmentId === selectedId),
    [data, selectedId]
  );

  const record = trpc.payments.record.useMutation({
    onSuccess: () => {
      // resetAmount, not setAmount(""): the balance has just changed, so
      // the box should show what is still owed, not sit empty.
      resetAmount();
      setNote("");
      toast.success("Payment recorded");
      // The all-dogs path replaces this toast with its own; the single-dog
      // path leaves it, and the banner below carries the figure either way.
      utils.payments.forBooking.invalidate({ appointmentId });
    },
    onError: error => toast.error(error.message),
  });

  const remove = trpc.payments.remove.useMutation({
    onSuccess: () => {
      toast.success("Payment removed");
      utils.payments.forBooking.invalidate({ appointmentId });
    },
    onError: error => toast.error(error.message),
  });

  /*
   * The charge somebody has asked for and not yet confirmed.
   *
   * It lives up here rather than in CardOnFileRow because there are now
   * TWO ways to ask for one — that row's own button, and picking Stripe
   * in the dropdown (Andy, 09/11/2026: "Make Stripe in the dropdown
   * actually charge the card on file"). Both open the same confirm,
   * which keeps one charge call, one decline path, and one place that
   * knows which card is on file.
   *
   * It holds a SNAPSHOT rather than a boolean, and that is the point.
   * The amount box and the dog picker sit directly beside the confirm,
   * so the figures behind a "Charge the card?" prompt can be edited
   * while it is open. Reading them live meant "Yes, charge it" charged
   * whatever they said by then, and the prompt printed no amount at
   * all, so nobody could see it had moved. What was agreed to is what
   * gets charged.
   */
  const [pendingCharge, setPendingCharge] = useState<PendingCharge | null>(
    null
  );

  if (isLoading || !data) {
    return (
      <p className="py-3 text-xs text-muted-foreground">Loading payments…</p>
    );
  }

  /**
   * "All dogs" — one tap at the counter for a household paying together.
   *
   * Lauren, 23/10/2026: "If they are paying all together do I just put
   * in the total amount here? It says one dogs name that's all." She
   * could not: the amount was validated against the SELECTED dog, so
   * $290 on a $290 two-dog booking came back "more than the $145.00
   * outstanding".
   *
   * The ledger still gets a row per dog — every report, invoice and
   * membership check reads it that way — but the person entering it
   * types one number.
   */
  const payingAll = selectedId === ALL_DOGS;
  const balances = data.appointments.map(a => ({
    appointmentId: a.appointmentId,
    petName: a.petName,
    outstanding: a.outstanding,
  }));

  /**
   * What the box shows: the balance owing, until somebody edits it.
   *
   * It follows whatever is selected, so switching from "All dogs" to one
   * dog swaps $290.00 for that dog's $145.00 without anyone retyping.
   * Nothing is prefilled once the balance is settled — an empty box is
   * the honest state when there is nothing left to take.
   */
  const outstandingForTarget = payingAll
    ? totalOutstanding(balances)
    : (selected?.outstanding ?? 0);
  const amount = prefilledAmount({
    edited: amountEdited,
    typed: typedAmount,
    outstanding: outstandingForTarget,
  });

  /**
   * Cash can be over-tendered; a card cannot.
   *
   * Lauren, 27/10/2026: a $110 groom paid with $200 cash was refused
   * outright — "That is more than the $110.00 outstanding" — so nothing
   * could be recorded while the client stood there. Handing over more
   * than the bill is simply how cash works.
   *
   * What gets RECORDED is what the salon keeps. $200 in and $90 out is
   * $110 of revenue; recording the $200 would put money the salon does
   * not have into every report.
   */
  const owedHere = payingAll
    ? totalOutstanding(balances)
    : (selected?.outstanding ?? null);
  const tender =
    acceptsOverTender(method) && amount.trim()
      ? cashTender({ tendered: amount, outstanding: owedHere })
      : null;
  const overTendered = Boolean(tender?.ok && tender.change > 0);
  // Once cash covers the bill, the amount APPLIED is what the rest of
  // the panel works from — never the tendered figure.
  const effectiveAmount =
    tender?.ok && overTendered ? tender.applied.toFixed(2) : amount;

  const spread =
    payingAll && effectiveAmount.trim()
      ? allocateAcrossDogs(effectiveAmount, balances)
      : null;
  const check =
    !payingAll && effectiveAmount.trim()
      ? validatePaymentAmount(effectiveAmount, {
          outstanding: selected?.outstanding ?? null,
          paid: selected?.paid ?? 0,
        })
      : null;
  const canSubmit = payingAll ? Boolean(spread?.ok) : Boolean(check?.ok);
  const error =
    tender && !tender.ok
      ? tender.error
      : payingAll
        ? spread && !spread.ok
          ? spread.error
          : null
        : check && !check.ok
          ? check.error
          : null;

  /**
   * Every line one press would pay, as chargeCardOnFile wants them.
   *
   * One definition, used both to arm the confirm and to decide whether
   * the card row's own button can do anything.
   */
  const chargeAllocations =
    payingAll && spread?.ok
      ? spread.allocations.map(a => ({
          appointmentId: a.appointmentId,
          amount: a.amount.toFixed(2),
        }))
      : canSubmit
        ? [{ appointmentId: selectedId, amount: effectiveAmount }]
        : [];

  /** Arm the confirm with what is on screen NOW. See PendingCharge. */
  const requestCharge = () =>
    setPendingCharge({
      allocations: chargeAllocations,
      amount: `$${effectiveAmount}`,
      who: payingAll
        ? balances.map(b => b.petName).join(" + ")
        : (selected?.petName ?? "this booking"),
    });

  const submit = async () => {
    if (!canSubmit) return;
    /* Worked out BEFORE anything is recorded. The success handler clears
       the amount box, so by the time it runs there is nothing left to
       compute a hand-back from — which is the whole bug. */
    const owing = handBackFor({
      tendered: amount,
      outstanding: owedHere,
      method,
    });
    /*
     * Stripe does not record, it charges — so it does not go to
     * payments.record at all. It opens the confirm on the card row
     * below, which is the one control that knows which card is on file
     * and what happens when there is none.
     *
     * It asks first because every other method here writes down money
     * that has already changed hands, and the staff using this dropdown
     * have spent months picking "Stripe" to mean exactly that. One
     * confirm is cheap against charging a client out of habit.
     */
    if (methodChargesCard(method)) {
      /* A negative amount is a refund, and this path cannot do one: the
         server answers "nothing to charge", which reads like a fault
         rather than an answer. Say what to do instead. */
      if (Number(effectiveAmount) < 0) {
        toast.error(
          "Stripe here charges the card. Refund in Stripe, then record it as Other."
        );
        return;
      }
      requestCharge();
      return;
    }
    if (payingAll && spread?.ok) {
      // Sequential, so a failure part-way leaves the rows that did land
      // rather than a half-applied batch nobody can see.
      try {
        for (const part of spread.allocations) {
          await record.mutateAsync({
            appointmentId: part.appointmentId,
            amount: part.amount.toFixed(2),
            method,
            note: note.trim() || undefined,
          });
        }
        setHandBack(owing);
        toast.success(
          owing
            ? `${describeHandBack(owing)} — ${describeAllocation(spread.allocations)}`
            : `Payment recorded — ${describeAllocation(spread.allocations)}`
        );
      } catch {
        // record's own onError has already said what went wrong.
      }
      return;
    }
    record.mutate(
      {
        appointmentId: selectedId,
        amount: effectiveAmount,
        method,
        note: note.trim() || undefined,
      },
      { onSuccess: () => setHandBack(owing) }
    );
  };

  return (
    <div className="space-y-3 rounded-xl border bg-muted/20 p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-sm font-semibold">
          <Banknote className="h-4 w-4 text-muted-foreground" /> Payments
        </p>
        <p className="flex flex-wrap items-center justify-end gap-x-2 text-xs text-muted-foreground">
          {creditBalance > 0 && (
            /* Before the totals, because it changes what to ask for. A
               client with credit on the account should not be handing
               over a card. */
            <span
              className="rounded-full bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
              title="Paid in advance and not yet used. Take it with the Store credit payment method."
            >
              {money(creditBalance)} store credit
            </span>
          )}
          {data.anyUnpriced ? (
            "Some dogs have no price yet"
          ) : (
            <>
              Booking {money(data.bookingTotal)} · paid{" "}
              {money(data.bookingPaid)} · owing{" "}
              <strong className="text-foreground">
                {money(data.bookingOutstanding)}
              </strong>
            </>
          )}
        </p>
      </div>

      {/*
        The change, kept where it can be read while the drawer is open.

        Lauren, 10/11/2026: "They gave me $300 cash... it doesnt work out
        change to give back." The figure existed, under the amount box,
        and the amount box is cleared the instant the payment lands — so
        it was on screen only while she was typing and gone by the time
        she needed it.

        At the TOP, not under the controls: on a phone the controls are
        below the fold by the time a two-dog booking has drawn its rows.
        Dismissed by a person pressing Done, never by a refetch, because
        the only thing that ends it is the coins leaving the drawer.
      */}
      {handBack && (
        <div
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 dark:border-emerald-900/60 dark:bg-emerald-950/40"
          role="status"
          data-testid="hand-back"
        >
          <div className="min-w-0">
            <p className="text-base font-bold text-emerald-800 dark:text-emerald-300">
              {describeHandBack(handBack)}
            </p>
            {/* The sum behind it, so a figure that looks wrong can be
                checked rather than argued with. */}
            <p className="text-[11px] text-emerald-700/80 dark:text-emerald-400/80">
              {describeTender(handBack)}
            </p>
          </div>
          <Button
            size="sm"
            variant="outline"
            className="h-8 shrink-0"
            onClick={() => setHandBack(null)}
          >
            Done
          </Button>
        </div>
      )}

      {/* Per dog: what it costs, what has been taken, what is left. */}
      <div className="space-y-1.5">
        {data.appointments.map(entry => (
          <div
            key={entry.appointmentId}
            className="rounded-lg border bg-background px-2.5 py-2"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold">{entry.petName}</span>
                {entry.status && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${STATUS_STYLE[entry.status] ?? ""}`}
                  >
                    {entry.status}
                  </span>
                )}
                {entry.overpaid && (
                  <span className="rounded-full bg-red-100 dark:bg-red-950/50 px-1.5 py-0.5 text-[10px] font-semibold text-red-700 dark:text-red-300">
                    overpaid
                  </span>
                )}
              </div>
              <span className="text-[11px] tabular-nums text-muted-foreground">
                {entry.total === null
                  ? "no price"
                  : `${money(entry.total)} · paid ${money(entry.paid)}`}
                {entry.outstanding !== null && entry.outstanding > 0 && (
                  <strong className="ml-1 text-foreground">
                    owing {money(entry.outstanding)}
                  </strong>
                )}
              </span>
            </div>

            {/* Where the figure comes from. Each dog on a booking carries its
                OWN extras, and the edit dialog shows only the dog being
                edited — so two dogs each with a $65 teeth clean read as one
                $65 and the booking looked overcharged. Spelling it out costs
                a line and removes the doubt. */}
            {entry.total !== null && (
              <p className="mt-0.5 text-[10px] text-muted-foreground">
                {entry.billedTotalOverride !== null ? (
                  <>
                    Price set by hand
                    {entry.billedOverrideReason
                      ? ` — ${entry.billedOverrideReason}`
                      : ""}
                  </>
                ) : (
                  <>
                    {money(entry.servicePrice ?? 0)} groom
                    {/* Each extra by name (ticket 0159): "+ $65 extras"
                        left staff opening the appointment to tell the
                        person collecting what the $65 was for. Falls back
                        to the total if the names are not there. */}
                    {entry.addOns?.length
                      ? entry.addOns.map((addOn, i) => (
                          <span key={i}>
                            {" "}+ {money(addOn.total)}{" "}
                            {addOn.quantity > 1 ? `${addOn.quantity} × ` : ""}
                            {addOn.name}
                          </span>
                        ))
                      : entry.addOnsTotal > 0 && (
                          <> + {money(entry.addOnsTotal)} extras</>
                        )}
                    {/* Named, not folded into "extras". A client querying
                        the bill asks about THIS line, and the answer is
                        that they agreed to it on the day — which is the
                        whole reason the quote was recorded. */}
                    {entry.approvedExtrasTotal > 0 && (
                      <>
                        {" "}
                        + {money(entry.approvedExtrasTotal)} agreed on the day
                      </>
                    )}
                  </>
                )}
              </p>
            )}

            {/* Each dog's price is changed on its own row.
                It used to sit under the payment picker further down, which
                acts on whichever dog is selected there — so with Louie
                picked there was no way to see that Lollie's price was
                editable at all. Andy, 13/10: "Why isn't Lollie's price able
                to be adjusted?" It was; it just said Louie. */}
            <BilledOverrideRow
              appointmentId={entry.appointmentId}
              petName={entry.petName}
              current={entry.billedTotalOverride}
              currentReason={entry.billedOverrideReason}
              computed={entry.total}
              onSaved={() => utils.payments.forBooking.invalidate()}
            />

            {entry.lines.length > 0 && (
              <ul className="mt-1.5 space-y-1 border-t pt-1.5">
                {entry.lines.map(line => (
                  <li
                    key={line.id}
                    className="flex items-center justify-between gap-2 text-[11px]"
                  >
                    <span className="truncate text-muted-foreground">
                      {PAYMENT_METHOD_LABELS[line.method as PaymentMethod] ??
                        line.method}
                      {line.payerFirstName && (
                        <>
                          {" "}
                          · {line.payerFirstName} {line.payerLastName}
                        </>
                      )}
                      {line.note && <> · {line.note}</>}
                    </span>
                    <span className="flex items-center gap-1.5 shrink-0">
                      <span
                        className={`tabular-nums font-semibold ${Number(line.amount) < 0 ? "text-red-600 dark:text-red-400" : ""}`}
                      >
                        {money(Number(line.amount))}
                      </span>
                      <button
                        type="button"
                        aria-label="Remove this payment"
                        className="text-muted-foreground hover:text-red-600 dark:hover:text-red-400 disabled:opacity-50"
                        disabled={remove.isPending}
                        onClick={() => remove.mutate({ paymentId: line.id })}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>

      {/* Take a payment */}
      <div className="space-y-2 border-t pt-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {multiDog && (
            <Select
              value={String(selectedId)}
              /* Dropping the prompt: it names dogs and an amount that
                 are about to stop being the ones on screen. */
              onValueChange={v => {
                setTarget(Number(v));
                resetAmount();
                setPendingCharge(null);
                setHandBack(null);
              }}
            >
              <SelectTrigger className="h-8 w-[7.5rem] text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {/* First, because paying for the whole household is the
                    common case at the counter — not the exception. */}
                <SelectItem
                  value={String(ALL_DOGS)}
                  className="text-xs font-semibold"
                >
                  All dogs {money(totalOutstanding(balances))}
                </SelectItem>
                {data.appointments.map(entry => (
                  <SelectItem
                    key={entry.appointmentId}
                    value={String(entry.appointmentId)}
                    className="text-xs"
                  >
                    {entry.petName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Input
            className="h-8 w-[6.5rem] text-xs"
            placeholder="0.00"
            inputMode="decimal"
            value={amount}
            onChange={e => setAmount(e.target.value)}
            onKeyDown={e => {
              if (e.key === "Enter") submit();
            }}
          />
          {/* Same reason, plus one of its own: with the prompt left open,
              switching to Cash flipped the button back to "Take payment"
              while "Yes, charge it" sat there still live. */}
          <Select
            value={method}
            onValueChange={v => {
              setMethod(v as PaymentMethod);
              setPendingCharge(null);
            }}
          >
            <SelectTrigger className="h-8 w-[8.5rem] text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PAYMENT_METHODS.map(m => (
                <SelectItem key={m} value={m} className="text-xs">
                  {PAYMENT_METHOD_LABELS[m]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input
            className="h-8 min-w-[6rem] flex-1 text-xs"
            placeholder="Note (optional)"
            value={note}
            onChange={e => setNote(e.target.value)}
          />
          <Button
            size="sm"
            className="h-8 gap-1.5"
            disabled={!canSubmit || record.isPending}
            onClick={submit}
          >
            {record.isPending && (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            )}
            {/* The label says which of the two things the press does.
                "Take payment" on a button that charges a real card is
                the ambiguity this whole change exists to remove. */}
            {methodChargesCard(method) ? "Charge card" : "Take payment"}
          </Button>
        </div>

        {/* The card on file, and since 09/11/2026 the one thing that
            charges it. It stays its own row because it shows WHICH card
            and whether it can be charged at all; picking Stripe in the
            dropdown opens this row's confirm rather than a second copy
            of it. */}
        <CardOnFileRow
          pending={pendingCharge}
          requestCharge={requestCharge}
          cancelCharge={() => setPendingCharge(null)}
          appointmentIds={
            payingAll ? balances.map(b => b.appointmentId) : [selectedId]
          }
          /* NOT selectedId: when every dog is being paid for at once that
             is the ALL_DOGS sentinel (-1), which is not an appointment
             and made the card lookup silently skip. The panel's own
             appointmentId is always a real row on this booking. */
          anchorAppointmentId={payingAll ? appointmentId : selectedId}
          /* What is actually owed, not what has been typed into the box —
             an empty box is not "nothing owing". */
          owingCents={Math.round((owedHere ?? 0) * 100)}
          allocations={chargeAllocations}
          note={note}
          onPaid={() => {
            // Same as a recorded payment: the balance just moved, so the
            // box shows what is still owed rather than sitting empty.
            resetAmount();
            setNote("");
            utils.payments.forBooking.invalidate({ appointmentId });
          }}
        />

        {/* Discounts belong at the counter as much as at booking: the
            reason for one often only emerges while the client is standing
            there. price is already net, so every total above reflects it. */}
        {selected && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/30 px-3 py-2">
            <span className="text-xs text-muted-foreground">
              {describeDiscount(
                selected.discountPercent,
                selected.discountReason
              ) ?? `No discount on ${selected.petName}`}
            </span>
            <ApplyDiscountDialog
              appointmentId={selected.appointmentId}
              grossPrice={
                selected.preDiscountPrice ??
                (selected.total != null ? selected.total.toFixed(2) : null)
              }
              currentPercent={selected.discountPercent}
              currentReason={selected.discountReason}
              sessionHasOtherPets={(data?.appointments.length ?? 0) > 1}
              onApplied={() => utils.payments.forBooking.invalidate()}
            />
          </div>
        )}

        {/* One tap for the two amounts anyone actually types. */}
        <div className="flex flex-wrap items-center gap-1.5">
          {!payingAll &&
            selected?.outstanding != null &&
            selected.outstanding > 0 && (
              <>
                <QuickAmount
                  label={`Balance ${money(selected.outstanding)}`}
                  onClick={() => setAmount(selected.outstanding!.toFixed(2))}
                />
                <QuickAmount
                  label={`Half ${money(splitEvenly(selected.outstanding, 2)[0])}`}
                  onClick={() =>
                    setAmount(
                      splitEvenly(selected.outstanding!, 2)[0].toFixed(2)
                    )
                  }
                />
                <QuickAmount
                  label={`Third ${money(splitEvenly(selected.outstanding, 3)[0])}`}
                  onClick={() =>
                    setAmount(
                      splitEvenly(selected.outstanding!, 3)[0].toFixed(2)
                    )
                  }
                />
              </>
            )}
          {payingAll && totalOutstanding(balances) > 0 && (
            <QuickAmount
              label={`Whole booking ${money(totalOutstanding(balances))}`}
              onClick={() => setAmount(totalOutstanding(balances).toFixed(2))}
            />
          )}
          {/* Read back which dogs the money lands on, before it does.
              A part payment fills one dog at a time, so "Agnes $145.00
              and Shirley $55.00" is worth seeing rather than assuming. */}
          {spread?.ok && (
            <span
              className="text-[11px] text-muted-foreground"
              data-testid="allocation-preview"
            >
              {describeAllocation(spread.allocations)}
            </span>
          )}
          {error && (
            <span className="text-[11px] text-red-600 dark:text-red-400">
              {error}
            </span>
          )}
          {/* The number the counter reads out while the drawer is open.
              Green and bold because handing back the wrong change is the
              mistake this is here to prevent. */}
          {!error && overTendered && tender?.ok && (
            <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
              {describeChange(tender.change)}
              <span className="ml-1.5 font-normal text-muted-foreground">
                — recording {`$${tender.applied.toFixed(2)}`}
              </span>
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

function QuickAmount({
  label,
  onClick,
}: {
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-full border bg-background px-2 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary"
    >
      {label}
    </button>
  );
}

/**
 * Type in what this dog is actually being charged.
 *
 * Andy, 13/10/2026: "Need to be able to change the payments section if
 * incorrect... manual overide always needed."
 *
 * The worked-out figure is right nearly always, but a price agreed at the
 * counter does not always decompose into a catalogue price and a list of
 * extras. Staff were otherwise left editing the groom price, or deleting an
 * add-on that genuinely happened, until the total came out right — which
 * makes the invoice lie about what was done.
 *
 * A reason is required. This overrides the salon's own price list, so a
 * year later the difference between a deliberate call and a mis-key has to
 * be readable.
 */
function BilledOverrideRow({
  appointmentId,
  petName,
  current,
  currentReason,
  computed,
  onSaved,
}: {
  appointmentId: number;
  petName: string;
  current: number | null;
  currentReason: string | null;
  computed: number | null;
  onSaved: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(
    current !== null ? current.toFixed(2) : ""
  );
  const [reason, setReason] = useState(currentReason ?? "");
  /* Fix desk 0181: after a price is set by hand, offer to put it on this
     dog's future bookings too. Null when there is nothing to offer. */
  const [carry, setCarry] = useState<{ price: number; count: number; dates: string[] } | null>(null);

  const save = trpc.payments.setBilledOverride.useMutation({
    onSuccess: result => {
      toast.success(
        result.cleared
          ? `${petName} back to the worked-out price`
          : `${petName} set to $${Number(amount).toFixed(2)}`
      );
      setOpen(false);
      setCarry(
        result.carry && result.carry.ids.length > 0
          ? { price: result.carry.price, count: result.carry.ids.length, dates: result.carry.dates }
          : null
      );
      onSaved();
    },
    onError: error => toast.error(error.message),
  });

  const carryForward = trpc.payments.applyPriceToFutureBookings.useMutation({
    onSuccess: result => {
      toast.success(
        `${petName}'s ${result.updated} future booking${result.updated === 1 ? "" : "s"} now $${Number(result.price ?? 0).toFixed(2)}`
      );
      setCarry(null);
      onSaved();
    },
    onError: error => toast.error(error.message),
  });

  const parsed = Number(amount);
  const canSave =
    amount.trim() !== "" &&
    Number.isFinite(parsed) &&
    parsed >= 0 &&
    reason.trim() !== "";

  // Collapsed: just the action. The line above this already says where
  // the figure came from, and repeating it on every dog of a booking
  // turns a two-dog panel into a wall of text.
  if (!open) {
    return (
      <>
      {carry && (
        <FuturePriceCarryPrompt
          petName={petName}
          price={carry.price}
          count={carry.count}
          dates={carry.dates}
          busy={carryForward.isPending}
          onYes={() => carryForward.mutate({ appointmentId })}
          onNo={() => setCarry(null)}
        />
      )}
      <div className="mt-1 flex gap-2">
        <button
          type="button"
          className="text-[10px] font-medium text-primary underline-offset-2 hover:underline"
          onClick={() => {
            setAmount(
              current !== null
                ? current.toFixed(2)
                : computed !== null
                  ? computed.toFixed(2)
                  : ""
            );
            setReason(currentReason ?? "");
            setOpen(true);
          }}
        >
          {current !== null
            ? `Change ${petName}'s price`
            : `Set ${petName}'s price by hand`}
        </button>
        {current !== null && (
          <button
            type="button"
            className="text-[10px] text-muted-foreground underline-offset-2 hover:underline disabled:opacity-50"
            disabled={save.isPending}
            onClick={() => save.mutate({ appointmentId, amount: null })}
          >
            Use worked-out price
          </button>
        )}
      </div>
      </>
    );
  }

  return (
    <div className="mt-1.5 space-y-2 rounded-md bg-muted/50 px-2 py-2">
      <p className="text-[11px] font-medium">
        What is {petName} actually being charged?
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          className="h-8 w-24 text-xs tabular-nums"
          inputMode="decimal"
          placeholder="0.00"
          value={amount}
          onChange={e => setAmount(e.target.value)}
        />
        <Input
          className="h-8 min-w-0 flex-1 text-xs"
          placeholder="Why — e.g. quoted before the coat matted"
          value={reason}
          onChange={e => setReason(e.target.value)}
        />
      </div>
      <p className="text-[10px] text-muted-foreground">
        This replaces the worked-out figure. The extras stay on the invoice as a
        record of what was done.
      </p>
      <div className="flex justify-end gap-1.5">
        <Button
          size="sm"
          variant="ghost"
          className="h-7 text-[11px]"
          onClick={() => setOpen(false)}
        >
          Cancel
        </Button>
        <Button
          size="sm"
          className="h-7 gap-1 text-[11px]"
          disabled={!canSave || save.isPending}
          onClick={() =>
            save.mutate({ appointmentId, amount, reason: reason.trim() })
          }
        >
          {save.isPending && <Loader2 className="h-3 w-3 animate-spin" />}
          Save price
        </Button>
      </div>
    </div>
  );
}

/**
 * The card-on-file control: charge it, or send the client to Stripe to
 * add one.
 *
 * It asks the server what state the card is in rather than deciding
 * here, because "chargeable" depends on things the browser does not
 * have — whether Stripe is configured on this deployment at all, and
 * what is genuinely owed after another till has taken money.
 *
 * The charge is confirmed first. Every other control in this panel
 * writes down something that already happened and is undoable by
 * deleting a row; this one takes money off a client, and a mis-click
 * means a refund and a phone call.
 */
function CardOnFileRow({
  appointmentIds,
  anchorAppointmentId,
  owingCents,
  allocations,
  note,
  onPaid,
  pending,
  requestCharge,
  cancelCharge,
}: {
  appointmentIds: number[];
  anchorAppointmentId: number;
  owingCents: number;
  /** Live — for whether a charge is possible at all. */
  allocations: Array<{ appointmentId: number; amount: string }>;
  note: string;
  onPaid: () => void;
  /* The confirm is owned by the panel, because picking Stripe in its
     dropdown opens this same one. Frozen — it is what gets charged. */
  pending: PendingCharge | null;
  requestCharge: () => void;
  cancelCharge: () => void;
}) {
  const [entering, setEntering] = useState(false);
  const utils = trpc.useUtils();
  // Whether the card can be typed in here, or has to go through
  // Stripe's hosted tab. Absent a publishable key the hosted link still
  // works, so this degrades rather than breaking.
  const { data: entry } = trpc.payments.cardEntryConfig.useQuery();
  const { data: card } = trpc.payments.cardOnFile.useQuery(
    { appointmentId: anchorAppointmentId, owingCents: Math.max(0, owingCents) },
    { enabled: anchorAppointmentId > 0 }
  );

  const charge = trpc.payments.chargeCardOnFile.useMutation({
    onSuccess: r => {
      cancelCharge();
      // A decline is a normal outcome, not an exception: the procedure
      // returns success:false rather than throwing, so it is reported
      // here rather than in onError.
      if (r.success) {
        toast.success(r.message);
        onPaid();
      } else toast.error(r.message);
    },
    onError: e => {
      cancelCharge();
      toast.error(e.message);
    },
  });

  const setupLink = trpc.payments.cardSetupLink.useMutation({
    onSuccess: ({ url }) => {
      // A new tab, not a redirect: the staff member is mid-booking and
      // the client types the card on the salon iPad or their own phone.
      window.open(url, "_blank", "noopener");
      toast.success(
        "Stripe's secure card page is open. It saves to this client for next time."
      );
    },
    onError: e => toast.error(e.message),
  });

  /*
   * This row hides itself when there is nothing to say — but it must
   * never hide while a charge has been ASKED for.
   *
   * Since 09/11/2026 picking Stripe in the dropdown opens this row's
   * confirm, so a row that returns null would make that press do
   * nothing whatsoever. That is the same silent dead button the panel
   * shipped once before, when a placeholder key left a Charge control
   * that could never work (see payments.cardOnFile). Hidden is fine;
   * hidden after somebody pressed charge is not.
   */
  if (!card) {
    /* With a dismiss, because this is also where an errored query
       lands: without one the prompt said "Checking…" for ever, and
       stayed armed to reappear once the query did answer. */
    return pending ? (
      <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-background px-3 py-2">
        <span className="text-xs text-muted-foreground">
          Checking the card on file…
        </span>
        <Button
          size="sm"
          variant="outline"
          className="ml-auto h-8"
          onClick={cancelCharge}
        >
          Cancel
        </Button>
      </div>
    ) : null;
  }

  const busy = charge.isPending || setupLink.isPending;
  const needsCard = card.state === "needs_card" || card.state === "expired";
  /** Whether this row's own button can do anything — live inputs. */
  const canCharge = card.state === "chargeable" && allocations.length > 0;
  /**
   * Whether the PROMPT can go through — the frozen snapshot, not the
   * live box. Asking the live one meant clearing the amount while the
   * prompt was open turned it into "Nothing owing to charge" over a
   * perfectly good snapshot that was still what would be charged.
   */
  const pendingChargeable =
    card.state === "chargeable" && (pending?.allocations.length ?? 0) > 0;

  if (card.state === "stripe_off") {
    return pending ? (
      <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-background px-3 py-2">
        <span className="text-xs font-semibold text-destructive">
          Stripe is not set up on this deployment — nothing was charged
        </span>
        <Button
          size="sm"
          variant="outline"
          className="ml-auto h-8"
          onClick={cancelCharge}
        >
          OK
        </Button>
      </div>
    ) : null;
  }

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-background px-3 py-2">
      <CreditCard className="h-4 w-4 shrink-0 text-muted-foreground" />
      <span className="text-xs text-muted-foreground">
        {card.card ?? (needsCard ? "No card on file" : "Card on file")}
      </span>
      <div className="ml-auto flex items-center gap-2">
        {pending && !pendingChargeable ? (
          /* Reachable only from the dropdown: this row's own button is
             disabled when there is nothing to charge, and turns into
             "Add a card" when there is none. Andy asked what the button
             does with no card linked — this is the answer, said before
             anything is attempted rather than as a decline afterwards.
             Expired first, because needsCard covers both and "no card
             on file" is wrong beside a row showing the card. */
          <>
            <span className="text-xs font-semibold text-destructive">
              {card.state === "expired"
                ? "That card has expired — replace it first"
                : needsCard
                  ? "No card on file — add one first"
                  : "Nothing owing to charge"}
            </span>
            <Button
              size="sm"
              variant="outline"
              className="h-8"
              onClick={cancelCharge}
            >
              OK
            </Button>
          </>
        ) : pending ? (
          <>
            {/* The amount and the dogs, from the snapshot: what is being
                agreed to has to be visible to agree to it. */}
            <span className="text-xs font-semibold">
              Charge {pending.amount} to the card on file for {pending.who}?
            </span>
            <Button
              size="sm"
              variant="outline"
              className="h-8"
              onClick={cancelCharge}
              disabled={busy}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              className="h-8 gap-1.5"
              disabled={busy}
              onClick={() =>
                charge.mutate({
                  allocations: pending.allocations,
                  note: note.trim() || undefined,
                })
              }
            >
              {charge.isPending && (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              )}
              Yes, charge it
            </Button>
          </>
        ) : (
          <Button
            size="sm"
            variant={needsCard ? "outline" : "default"}
            className="h-8 gap-1.5"
            disabled={busy || (!needsCard && !canCharge)}
            onClick={() => {
              if (!needsCard) return requestCharge();
              // In place when we can, Stripe's tab when we cannot.
              if (entry?.inPlace) setEntering(true);
              else setupLink.mutate({ appointmentId: anchorAppointmentId });
            }}
          >
            {setupLink.isPending && (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            )}
            {card.action}
          </Button>
        )}
      </div>
      {/* The server writes the hint without knowing how this browser will
          collect the card, so it says "Opens Stripe's secure page" —
          true of the hosted fallback and wrong once in-place entry is
          on. Correct it here, where that is known. */}
      {(() => {
        const hint =
          needsCard && entry?.inPlace
            ? "Type it in here on Stripe's own fields. Saved to this client for next time."
            : card.hint;
        return hint ? (
          <p className="w-full text-[11px] leading-snug text-muted-foreground">
            {hint}
          </p>
        ) : null;
      })()}
      <CardEntryDialog
        appointmentId={anchorAppointmentId}
        open={entering}
        onOpenChange={setEntering}
        onSaved={() => utils.payments.cardOnFile.invalidate()}
      />
    </div>
  );
}

/**
 * Fix desk 0181, Lauren 17/12/2026: a price set by hand at checkout stayed
 * on that one visit, and "future bookings still have $145". Offered, never
 * assumed: a hand-set price is often a one-off.
 */
export function FuturePriceCarryPrompt({
  petName,
  price,
  count,
  dates = [],
  busy,
  onYes,
  onNo,
}: {
  petName: string;
  price: number;
  count: number;
  /** Which bookings, e.g. "5 Jan", so nobody reprices one by surprise. */
  dates?: string[];
  busy: boolean;
  onYes: () => void;
  onNo: () => void;
}) {
  return (
    <div className="mt-1.5 space-y-1.5 rounded-md border border-primary/30 bg-primary/5 px-2 py-2">
      <p className="text-[11px]">
        {petName} has {count} future booking{count === 1 ? "" : "s"} for this
        service at a different price{dates.length > 0 ? ` (${dates.join(", ")})` : ""}.
        Use ${price.toFixed(2)} for {count === 1 ? "it" : "them"} too?
      </p>
      <div className="flex justify-end gap-1.5">
        <Button size="sm" variant="ghost" className="h-7 text-[11px]" onClick={onNo}>
          Just this visit
        </Button>
        <Button size="sm" className="h-7 text-[11px]" disabled={busy} onClick={onYes}>
          {busy ? "Saving..." : `Use $${price.toFixed(2)} from now on`}
        </Button>
      </div>
    </div>
  );
}
