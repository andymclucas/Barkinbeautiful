import { parseBrisbaneLocalDateTime } from "./localDateTime";

/**
 * A Brisbane calendar month as an instant range, plus each day's key.
 *
 * Fix desk 0178, Lauren 17/12/2026: "It only has a green dot on the 1st of
 * each month". calendar.monthCapacity took the 1st at Brisbane midnight,
 * then found the month's end from that instant's UTC fields. Brisbane
 * midnight on the 1st is 14:00 UTC on the LAST day of the month before, so
 * "next month" came out as the 1st of THIS month at UTC midnight: the
 * range was the first ten hours of the 1st, and the rail got one dot.
 *
 * Both ends are now Brisbane midnights, and the day keys are counted as
 * dates rather than by stepping 24 hours from an instant.
 */
export function brisbaneMonthRange(month: string): { from: Date; to: Date; dayKeys: string[] } {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) throw new Error(`Not a month: ${month}`);
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const next = new Date(Date.UTC(year, monthIndex + 1, 1));
  const nextKey = `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}`;
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  return {
    from: parseBrisbaneLocalDateTime(`${month}-01T00:00:00`),
    to: parseBrisbaneLocalDateTime(`${nextKey}-01T00:00:00`),
    dayKeys: Array.from({ length: daysInMonth }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`),
  };
}
