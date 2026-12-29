import { useState } from "react";
import { Ban, Pencil, Trash2 } from "lucide-react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import {
  describeBlockout,
  type BlockoutLike,
} from "@shared/blockoutDescription";

/**
 * The red bar at the top of a blocked-out stretch on the day calendar.
 *
 * A tap says what the time is blocked for (0199, Lauren 29/12/2026), then
 * offers Edit and Remove. It used to go straight into the edit dialog,
 * and the narrow column had already cut the reason off the bar.
 */
export function BlockoutBar({
  blockout,
  staffName,
  onEdit,
  onRemove,
}: {
  blockout: BlockoutLike;
  staffName?: string | null;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const [open, setOpen] = useState(false);
  const d = describeBlockout(blockout);
  return (
    <div className="pointer-events-auto absolute top-1 left-1 right-1 flex items-center justify-between gap-1 rounded border border-red-200 bg-red-50 px-1.5 py-0.5 dark:border-red-900/50 dark:bg-red-950/40">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            className="flex min-w-0 flex-1 items-center gap-1 text-left text-[10px] font-semibold text-red-600 hover:underline dark:text-red-400"
            title={
              d.reason ? `${d.reason} (${d.when})` : `Blocked out (${d.when})`
            }
            onClick={e => e.stopPropagation()}
          >
            <Ban className="h-2.5 w-2.5 shrink-0" />
            <span className="truncate">{d.barLabel}</span>
          </button>
        </PopoverTrigger>
        <PopoverContent
          className="w-64 p-3"
          align="start"
          onClick={e => e.stopPropagation()}
        >
          <p className="text-xs font-semibold uppercase tracking-wide text-red-600 dark:text-red-400">
            Blocked out{staffName ? ` · ${staffName}` : ""}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">{d.when}</p>
          <p
            className={
              d.reason
                ? "mt-2 text-sm font-medium"
                : "mt-2 text-sm italic text-muted-foreground"
            }
          >
            {d.reason ?? "No reason given"}
          </p>
          <div className="mt-3 flex gap-2">
            <Button
              size="sm"
              variant="outline"
              className="flex-1"
              onClick={() => {
                setOpen(false);
                onEdit();
              }}
            >
              <Pencil className="mr-1 h-3.5 w-3.5" /> Edit
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="flex-1 text-red-600 hover:text-red-700"
              onClick={() => {
                setOpen(false);
                onRemove();
              }}
            >
              <Trash2 className="mr-1 h-3.5 w-3.5" /> Remove
            </Button>
          </div>
        </PopoverContent>
      </Popover>
      <button
        type="button"
        className="shrink-0 text-red-400 hover:text-red-600 dark:hover:text-red-400"
        title="Remove"
        aria-label="Remove blocked-out time"
        onClick={e => {
          e.stopPropagation();
          onRemove();
        }}
      >
        <Trash2 className="h-3 w-3" />
      </button>
    </div>
  );
}
