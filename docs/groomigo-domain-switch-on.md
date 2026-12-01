# Switching on groomigo.com.au (01/12/2026)

Andy, 01/12/2026: "the domain needs to be Groomigo, not Barkin' Beautiful.
That is the salon, not the software." Domain chosen: **groomigo.com.au**.

## What the code does once it is on

| Who                     | Address                                            |
| ----------------------- | -------------------------------------------------- |
| Barkin' Beautiful staff | staff.barkinbeautiful.com.au (unchanged)           |
| Barkin' Beautiful clients | clients.barkinbeautiful.com.au (unchanged)       |
| Any other salon's staff | app.groomigo.com.au                                |
| Any other salon's clients | `<slug>.groomigo.com.au`, or the salon's own domain (`tenants.custom_domain`) |
| Sign-up page and its code email | app.groomigo.com.au                        |

Rule: `shared/salonHosts.ts`. Lookup: `server/salonLinks.ts`. Every link
sent to a salon's clients or staff goes through `getSalonClientBaseUrl` /
`getSalonStaffBaseUrl`; `server/portalHosting.test.ts` fails if a link file
calls `getPortalBaseUrl()` directly again.

The switch is the `PLATFORM_DOMAIN` environment variable. **Unset, every
salon keeps today's addresses**, so merging the code changes nothing.
`server/hostTenant.ts` already reads it to work out which salon a booking
page or portal visit belongs to.

## Steps, in order

1. **DNS for groomigo.com.au** (at whoever holds the domain):
   - `app` — CNAME to the Render web service's `.onrender.com` host.
   - `*` (wildcard) — CNAME to the same host, so every salon's subdomain
     works without adding a record each time.
2. **Render → web service → Settings → Custom Domains**: add
   `app.groomigo.com.au` and `*.groomigo.com.au`. Render issues the
   certificates; the wildcard needs the DNS verification record Render
   shows for it. Wait until both say *Verified* / *Certificate issued*.
3. **Check both answer** before going further:
   `https://app.groomigo.com.au/login` and
   `https://test-groomigo-salon.groomigo.com.au/portal/login` should both
   show the app.
4. **Render → Environment**: set `PLATFORM_DOMAIN=groomigo.com.au` on the
   web service. It redeploys.
5. **Resend**: nothing to do — emails still come from the verified
   `barkinbeautiful.com.au` sender with the salon's name in front. Sending
   from `@groomigo.com.au` is a separate job (verify that domain in Resend).

Do steps 1–3 before 4. A link to an address nothing answers on is worse
than one on the wrong salon's address that works.

## Before setting it, check

`PLATFORM_DOMAIN` must not already be set to something else (an early plan
said `groomigo.com`). If it is, other salons' links would already point at
a domain with no DNS.

## Still on Barkin' Beautiful's address, deliberately or for later

- Twilio's status callback and the voicemail greeting: server to server,
  never seen by a person.
- The client portal assistant's guide (`shared/portalAssistantGuide.ts`)
  and the staff support guide (`shared/supportKnowledge.ts`) name
  clients.barkinbeautiful.com.au in their text.
- Booking-source tagging (`server/bookingSourceHosts.ts`) treats only
  Barkin' Beautiful's hosts as "direct".
- Signing in at a new address means signing in once more there: cookies
  belong to the address they were set on.
