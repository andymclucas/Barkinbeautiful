import { useEffect, useState } from "react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

/**
 * How a booking is paid, on the edit panel (Andy, 01/12/2026: "set up the
 * recurring appts and use store credit as the payment method"). A booking
 * set to store credit is paid from the client's credit when it is marked
 * complete; one paid on the day leaves the credit alone. In a repeat, the
 * change can cover the later visits too, so a series booked before this
 * existed can be switched in one go.
 */
export function PaymentPlanControl({
  appointmentId,
  payWithStoreCredit,
  inSeries,
  onChanged,
}: {
  appointmentId: number;
  payWithStoreCredit: boolean | number | null | undefined;
  inSeries: boolean;
  onChanged?: () => void;
}) {
  const [credit, setCredit] = useState(Boolean(Number(payWithStoreCredit)));
  const [wholeSeries, setWholeSeries] = useState(true);
  useEffect(() => { setCredit(Boolean(Number(payWithStoreCredit))); }, [appointmentId, payWithStoreCredit]);

  const save = trpc.calendar.setPaymentPlan.useMutation({
    onSuccess: (r, vars) => {
      const what = vars.payWithStoreCredit ? "Paid from store credit" : "Paid on the day";
      toast.success(r.changed > 1 ? `${what}: ${r.changed} visits updated` : `${what}`);
      onChanged?.();
    },
    onError: (e) => { toast.error(e.message); setCredit(Boolean(Number(payWithStoreCredit))); },
  });

  const choose = (value: string) => {
    const next = value === "credit";
    setCredit(next);
    save.mutate({ appointmentId, payWithStoreCredit: next, scope: inSeries && wholeSeries ? "series" : "this" });
  };

  return (
    <div className="space-y-1.5 rounded-lg border bg-muted/30 px-3 py-2" data-testid="payment-plan">
      <Label className="text-xs">Payment</Label>
      <Select value={credit ? "credit" : "day"} onValueChange={choose} disabled={save.isPending}>
        <SelectTrigger aria-label="Payment" className="h-8"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="day">Pay on the day</SelectItem>
          <SelectItem value="credit">Store credit</SelectItem>
        </SelectContent>
      </Select>
      {inSeries && (
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          <input type="checkbox" className="h-3.5 w-3.5 accent-primary" checked={wholeSeries} onChange={(e) => setWholeSeries(e.target.checked)} />
          Also change the later visits in this repeat
        </label>
      )}
    </div>
  );
}
