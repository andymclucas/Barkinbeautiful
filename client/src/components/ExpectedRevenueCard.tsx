import { useState } from "react";
import { Target, Pencil } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { parseWeeklyTarget, type ExpectedRevenue } from "@shared/expectedRevenue";

const money = (n: number) =>
  `$${n.toLocaleString("en-AU", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;

export interface ExpectedRevenueViewProps {
  data: ExpectedRevenue & {
    days: number;
    weeklyTarget: number | null;
    bookings: number;
    unpriced: number;
    canSetTarget: boolean;
  };
  onSaveTarget?: (weeklyTarget: number | null) => void;
  saving?: boolean;
}

/**
 * Expected revenue for the chosen period against the salon's weekly target
 * (fix desk 0200). A forecast: it sits apart from "Revenue received" and is
 * never added to it.
 */
export function ExpectedRevenueView({ data, onSaveTarget, saving }: ExpectedRevenueViewProps) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(data.weeklyTarget != null ? String(data.weeklyTarget) : "");
  const gap = data.gap;
  const gapTone =
    gap == null ? "" : gap >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400";

  const save = () => {
    const parsed = parseWeeklyTarget(text);
    if (parsed != null && Number.isNaN(parsed)) {
      toast.error("Enter the target as a dollar amount, like 15600");
      return;
    }
    onSaveTarget?.(parsed);
    setEditing(false);
  };

  return (
    <Card>
      <CardContent className="p-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Expected revenue</p>
            <p className="mt-1 text-2xl lg:text-3xl font-bold font-display tabular-nums text-sky-700 dark:text-sky-400">
              {money(data.expected)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {money(data.booked)} booked across {data.bookings} appointment{data.bookings === 1 ? "" : "s"} +{" "}
              {money(data.memberships)} memberships
              {data.unpriced > 0 ? ` · ${data.unpriced} with no price, not counted` : ""}
            </p>
          </div>
          <div className="min-w-[12rem] text-right">
            <div className="flex items-center justify-end gap-1.5 text-xs font-medium text-muted-foreground uppercase tracking-wide">
              <Target className="h-3.5 w-3.5" /> Target{data.days !== 7 ? ` for ${data.days} days` : ""}
              {data.canSetTarget && !editing && (
                <button
                  type="button"
                  aria-label="Change weekly target"
                  className="ml-1 hover:text-foreground"
                  onClick={() => setEditing(true)}
                >
                  <Pencil className="h-3 w-3" />
                </button>
              )}
            </div>
            {editing ? (
              <div className="mt-1 flex items-center justify-end gap-2">
                <Input
                  aria-label="Weekly target"
                  className="h-8 w-28 text-right"
                  value={text}
                  placeholder="15600"
                  onChange={(e) => setText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") save();
                  }}
                />
                <span className="text-xs text-muted-foreground">/ week</span>
                <Button size="sm" onClick={save} disabled={saving}>
                  Save
                </Button>
              </div>
            ) : data.target != null && gap != null ? (
              <>
                <p className="mt-1 text-lg font-semibold tabular-nums">{money(data.target)}</p>
                <p className={`text-sm font-semibold tabular-nums ${gapTone}`}>
                  {gap >= 0 ? `${money(gap)} over target` : `${money(-gap)} short`}
                  {data.percentOfTarget != null ? ` · ${data.percentOfTarget}%` : ""}
                </p>
              </>
            ) : (
              <p className="mt-1 text-sm text-muted-foreground">
                {data.canSetTarget ? "No weekly target set yet" : "No target set"}
              </p>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export function ExpectedRevenueCard({ fromKey, toKey }: { fromKey: string; toKey: string }) {
  const utils = trpc.useUtils();
  const { data } = trpc.expectedRevenue.get.useQuery({ fromKey, toKey });
  const setTarget = trpc.expectedRevenue.setTarget.useMutation({
    onSuccess: () => {
      toast.success("Weekly target saved");
      utils.expectedRevenue.get.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });
  if (!data) return null;
  return (
    <ExpectedRevenueView
      key={`${data.weeklyTarget ?? ""}`}
      data={data}
      saving={setTarget.isPending}
      onSaveTarget={(weeklyTarget) => setTarget.mutate({ weeklyTarget })}
    />
  );
}
