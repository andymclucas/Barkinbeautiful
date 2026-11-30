/**
 * Signing in to the client portal with a code texted to your mobile
 * (ticket 0108, Andy, 30/11/2026).
 *
 * Why: the Meta ads brought 142 landing-page views and no bookings, and
 * Lauren's read was that existing clients cannot get in. Only 234 of the
 * salon's ~10,000 clients had a portal account; the rest needed a staff
 * invitation or an email the salon does not have. Andy chose:
 *
 *   - "Any client on file": any existing client whose mobile is on file
 *     can sign in. The first sign-in turns their portal on, and the
 *     service agreement is the first page (the portal's AgreementGate,
 *     enforced on the server by every booking procedure).
 *   - "Pick their name": a mobile shared by two client records (7 numbers,
 *     14 clients, on 30/11/2026) shows the first names on it after the
 *     code, and the person picks theirs.
 *
 * Holding the phone is the proof: the code goes only to that number.
 * Pure rules here; the sending and the session live in
 * server/routers/portalPhoneSignIn.ts.
 */

/**
 * An Australian mobile as 04XXXXXXXX, or null. Only mobiles: a landline
 * cannot receive the code, so asking for one would only ever fail.
 */
export function normaliseAuMobile(input: string | null | undefined): string | null {
  let digits = String(input ?? "").replace(/\D/g, "");
  if (digits.startsWith("0061")) digits = digits.slice(4);
  else if (digits.startsWith("61")) digits = digits.slice(2);
  if (digits.length === 9 && digits.startsWith("4")) digits = `0${digits}`;
  return /^04\d{8}$/.test(digits) ? digits : null;
}

/** The last nine digits: how a stored number, in whatever format, is matched. */
export function mobileMatchKey(mobile: string): string {
  return mobile.replace(/\D/g, "").slice(-9);
}

/**
 * Every way the same Australian mobile is stored once its non-digits are
 * stripped. Matching the whole stripped number against these, rather than
 * its last nine digits, keeps an overseas number that happens to end the
 * same way (a UK +44 7412 345678) from matching an 0412 345 678.
 */
export function mobileStoredForms(mobile: string): string[] {
  const key = mobileMatchKey(mobile);
  return [`0${key}`, `61${key}`, `0061${key}`, key];
}

/** A code is honoured only this long after it was texted (the text says 15 minutes). */
export const PHONE_CODE_LIFETIME_MS = 15 * 60 * 1000;

/** International form for Twilio. */
export function mobileToE164(mobile: string): string {
  return `+61${mobileMatchKey(mobile)}`;
}

export type PhoneSignInCandidate = {
  id: number;
  tenantId: number;
  /** clients.status. A blocked client cannot open a portal by phone. */
  status?: string | null;
  firstName: string | null;
  lastName: string | null;
  portalAccountStatus: string;
  portalSessionVersion: number;
  portalLastSignedInAt: Date | string | null;
  smsOptedOutAt?: Date | string | null;
};

/**
 * Who a mobile may sign in as. Not a client whose portal staff revoked,
 * not a blocked client, not a held client, and not one who replied STOP
 * (Twilio would refuse the text anyway). Lapsed and inactive clients are
 * in: they are exactly who the ads are bringing back.
 */
export function phoneSignInAccounts<T extends PhoneSignInCandidate>(
  candidates: readonly T[],
  isHeld: (c: T) => boolean,
): T[] {
  return candidates
    .filter((c) => c.portalAccountStatus !== "revoked" && c.status !== "blocked" && !c.smsOptedOutAt && !isHeld(c))
    .sort((a, b) => a.tenantId - b.tenantId || a.id - b.id);
}

/**
 * What the code is tied to: every account on the number as it is now.
 * Any sign-in moves one of those accounts on, so a used code stops
 * matching, the same single-use trick as the emailed code.
 */
export function phoneSignInClaim(accounts: readonly PhoneSignInCandidate[]): string {
  return accounts
    .map((a) => `${a.tenantId}:${a.id}:${a.portalSessionVersion}:${a.portalLastSignedInAt ? new Date(a.portalLastSignedInAt).getTime() : 0}`)
    .join("|");
}

/** The names shown when a number is shared: first name and last initial only. */
export function phoneSignInChoices(accounts: readonly PhoneSignInCandidate[]): Array<{ clientId: number; name: string }> {
  return accounts.map((a) => {
    const first = (a.firstName ?? "").trim() || "Client";
    const initial = (a.lastName ?? "").trim().charAt(0);
    return { clientId: a.id, name: initial ? `${first} ${initial.toUpperCase()}.` : first };
  });
}

/** The text. Short: one SMS segment. */
export function phoneSignInSms(salonName: string, code: string): string {
  return `${code} is your ${salonName} sign-in code. It works for 15 minutes. Didn't ask for it? Ignore this text.`;
}

/** The same answer whether or not the number is on file, so the form can't be used to find clients. */
export const PHONE_CODE_SENT_MESSAGE =
  "If that mobile is on file with the salon, we've texted it a 6-digit code. It works for 15 minutes.";
