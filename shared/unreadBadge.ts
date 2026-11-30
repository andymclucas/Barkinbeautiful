/**
 * The "unread" badge beside Conversations on Messages.
 *
 * It counts unread texts AND unread missed calls, so it agrees with "Mark
 * all as read". Andy, 30/11/2026, looking at "1 unread" with nothing
 * highlighted in the list: "Where is the unread one?" It was a voicemail
 * in Missed Calls above. So the badge now says which kind it is.
 */
export function unreadBadgeLabel(texts: number, missedCalls: number): string | null {
  const t = Math.max(0, texts);
  const c = Math.max(0, missedCalls);
  if (t === 0 && c === 0) return null;
  const calls = `${c} missed call${c === 1 ? "" : "s"}`;
  if (t === 0) return `${calls} unread`;
  if (c === 0) return `${t} unread`;
  return `${t} unread · ${calls}`;
}
