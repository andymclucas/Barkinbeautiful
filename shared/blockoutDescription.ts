/**
 * What a blocked-out stretch on the calendar says about itself.
 *
 * Lauren, 29/12/2026: "Is there a way when you press on a blocked out area it
 * tells me what it's blocked out for? The reason? Like needs to finish at
 * 3pm.. dr appointment or something.."
 *
 * The reason was always stored (staff_blockouts.reason), but in the day
 * view's narrow staff columns the bar printed the TIME first and truncated
 * before the reason was reached, and a tap went straight into the edit
 * dialog. So the bar now leads with the reason, and a tap opens a card that
 * says it in full before offering Edit or Remove.
 */

export interface BlockoutLike {
  isFullDay: boolean;
  startTime: string | null;
  endTime: string | null;
  reason: string | null;
}

/** "13:05" -> "1:05 pm". Anything unparseable is returned as given. */
export function formatBlockoutTime(hhmm: string | null): string {
  if (!hhmm) return "";
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return hhmm;
  const h = Number(m[1]);
  const min = m[2];
  if (h > 23) return hhmm;
  const suffix = h >= 12 ? "pm" : "am";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${min} ${suffix}`;
}

export interface BlockoutDescription {
  /** The reason as typed, trimmed; null when none was given. */
  reason: string | null;
  /** "All day", or "11:30 am – 5:00 pm". */
  when: string;
  /** The short text on the calendar bar: the reason first, so a narrow column still shows it. */
  barLabel: string;
}

export function describeBlockout(b: BlockoutLike): BlockoutDescription {
  const reason = b.reason?.trim() ? b.reason.trim() : null;
  const partial = !b.isFullDay && !!b.startTime && !!b.endTime;
  const when = partial
    ? `${formatBlockoutTime(b.startTime)} – ${formatBlockoutTime(b.endTime)}`
    : "All day";
  const shortWhen = partial ? `${b.startTime}–${b.endTime}` : "";
  const barLabel = reason
    ? shortWhen
      ? `${reason} · ${shortWhen}`
      : reason
    : shortWhen
      ? `${shortWhen} Blocked`
      : "Day Off";
  return { reason, when, barLabel };
}
