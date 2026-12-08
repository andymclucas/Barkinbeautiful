/**
 * The waitlist: clients wanting a slot that does not exist yet.
 *
 * The flow has three hands on it, on purpose.
 *
 *   JOIN — a client goes on the list for a dog, a window and ideally a
 *   groomer. Added by staff while they are already on the phone, which
 *   is when the conversation actually happens.
 *
 *   OFFER — a booking is cancelled, staff see who was waiting for a slot
 *   like it, and choose who to text. Not automatic: a freed slot is
 *   often filled by moving another dog, and a text that went out before
 *   anyone thought about that has already given it away.
 *
 *   CLAIM — the client taps and says yes please. That is a REQUEST, not
 *   a booking, because the same slot is offered to several people and
 *   two of them can tap it. Approving is what decides between them, and
 *   it re-checks the slot is still free before writing an appointment.
 *
 * ## Procedure types
 *
 * `operationalProcedure` for the staff side: putting a client on the
 * list, seeing who is waiting and offering a slot are salon-floor work,
 * and `protectedProcedure` would lock out every restricted staff
 * account. Each re-checks the tenant.
 *
 * `publicProcedure` for the two the client touches, which are reached by
 * a token and nothing else.
 */
import { getSalonClientBaseUrl } from "../salonLinks";
import { z } from "zod";
import { and, asc, desc, eq, inArray, ne, or, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { router, publicProcedure, operationalProcedure, tenantOf } from "../_core/trpc";
import { getAppointmentMembershipCoverage } from "../appointmentCoverage";
import { getDb } from "../db";
import {
  clients, pets, staff, tenants, appointments,
  waitlistEntries, waitlistOffers, smsLogs,
} from "../../drizzle/schema";
import { requireApprovedStaffTenant } from "../staffAccess";
import { loadVipMembers } from "../vipMembers";
import { sendSms } from "../sms";
import { nanoid } from "nanoid";
import { departedBookingMessage } from "@shared/petBookable";
import { brisbaneDateKey } from "@shared/localDateTime";
import { properName } from "@shared/personName";
import {
  MAX_ACTIVE_ENTRIES_PER_CLIENT,
  MAX_WAITLIST_WINDOW_DAYS,
  createWaitlistToken, hashWaitlistToken, matchesSlot, offerState,
  rankMatches, waitlistOfferSms, waitlistOfferUrl, windowLengthDays,
} from "@shared/waitlist";
import { settleWaitlistEntries } from "../waitlistSettle";
import { assertDogsNotAlreadyBookedThatDay } from "../duplicateBooking";
import { entryPetIds, joinDogNames, splitEntryPets, MAX_DOGS_PER_WAITLIST_ENTRY } from "@shared/waitlistPets";

/**
 * Turn each entry's petName into every dog on it ("Zoey & Max") and add
 * petIds, with one query for all the extra dogs' names. Entries with one
 * dog come back unchanged apart from petIds.
 */
async function withAllDogs<T extends { petId: number; petName: string; extraPetIds?: unknown }>(
  db: any, rows: T[],
): Promise<Array<T & { petIds: number[] }>> {
  const extraIds = Array.from(new Set(rows.flatMap((r) => entryPetIds(r.petId, r.extraPetIds).slice(1))));
  const names = new Map<number, string>();
  if (extraIds.length > 0) {
    const found = await db.select({ id: pets.id, name: pets.name }).from(pets).where(inArray(pets.id, extraIds));
    for (const f of found) names.set(f.id, f.name);
  }
  return rows.map((r) => {
    const ids = entryPetIds(r.petId, r.extraPetIds);
    const label = joinDogNames([r.petName, ...ids.slice(1).map((id) => names.get(id) ?? "")]);
    return { ...r, petIds: ids, petName: label || r.petName };
  });
}

const DATE_KEY = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** Clients may only add themselves where the salon has switched it on. */
async function requireWaitlistSignupEnabled(db: any, tenantId: number) {
  const [row] = await db.select({ enabled: tenants.waitlistSignupEnabled })
    .from(tenants).where(eq(tenants.id, tenantId)).limit(1);
  if (!row?.enabled) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Our online waitlist isn't open just now. Please give us a call and we'll add you.",
    });
  }
}

async function assertTenant(db: any, ctx: any, tenantId: number) {
  const portalStaff = await requireApprovedStaffTenant(db, ctx.user);
  if (portalStaff && portalStaff.tenantId !== tenantId) {
    throw new TRPCError({ code: "FORBIDDEN", message: "This salon is not available to your staff profile" });
  }
}

/** Minutes from Brisbane midnight, for matching against a time-of-day preference. */
function brisbaneMinutes(instant: Date): number {
  const hhmm = instant.toLocaleTimeString("en-GB", {
    hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Australia/Brisbane",
  });
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

/** "Wed 4 Nov, 9:30am", for the offer text and the client's page. */
function whenLabel(instant: Date): string {
  return instant.toLocaleString("en-AU", {
    weekday: "short", day: "numeric", month: "short",
    hour: "numeric", minute: "2-digit", timeZone: "Australia/Brisbane",
  });
}

/**
 * The client and dog for someone not picked from the salon's records:
 * the existing client if the phone (or email) is already on file, so a
 * known client never becomes a second record, else a new one; the dog by
 * name on that client, else a new one. Used by the public form and by
 * staff adding a caller who is not on file yet (ticket 0148).
 */
async function findOrCreateClientAndPet(
  db: any,
  tenantId: number,
  input: { firstName: string; lastName: string; phone: string; email?: string; petName: string; breed?: string },
): Promise<{ clientId: number; petId: number }> {
  const email = input.email?.trim().toLowerCase() || null;
  const identity = email ? or(eq(clients.email, email), eq(clients.phone, input.phone)) : eq(clients.phone, input.phone);
  let [client] = await db.select({ id: clients.id }).from(clients)
    .where(and(eq(clients.tenantId, tenantId), identity)).limit(1);
  if (!client) {
    const [created] = await db.insert(clients).values({
      tenantId, ...properName(input),
      phone: input.phone, email, status: "active",
    });
    client = { id: (created as any).insertId as number };
  }

  const [existingPet] = await db.select({ id: pets.id }).from(pets).where(and(
    eq(pets.tenantId, tenantId), eq(pets.clientId, client.id), eq(pets.name, input.petName),
  )).limit(1);
  let petId = existingPet?.id as number | undefined;
  if (!petId) {
    const [createdPet] = await db.insert(pets).values({
      tenantId, clientId: client.id, name: input.petName, breed: input.breed || null,
    });
    petId = (createdPet as any).insertId as number;
  }
  return { clientId: client.id, petId };
}

const NEW_CLIENT_FIELDS = {
  firstName: z.string().trim().min(1).max(100),
  lastName: z.string().trim().min(1).max(100),
  phone: z.string().trim().min(6).max(30),
  email: z.string().trim().email().max(320).optional().or(z.literal("")),
  petName: z.string().trim().min(1).max(100),
  breed: z.string().trim().max(100).optional(),
};

export const waitlistRouter = router({
  /** Put a client on the list. Usually typed while they are on the phone. */
  join: operationalProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      clientId: z.number(),
      /** One dog (the original shape) ... */
      petId: z.number().optional(),
      /** ... or several waiting for the same slot (11/11/2026). */
      petIds: z.array(z.number().int().positive()).min(1).max(MAX_DOGS_PER_WAITLIST_ENTRY).optional(),
      serviceType: z.string().max(40).optional(),
      preferredStaffId: z.number().optional(),
      earliestDate: DATE_KEY,
      latestDate: DATE_KEY,
      timeOfDay: z.enum(["any", "morning", "afternoon"]).default("any"),
      note: z.string().trim().max(500).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const tenantId = tenantOf(ctx, input);
      await assertTenant(db, ctx, tenantId);

      const length = windowLengthDays(input.earliestDate, input.latestDate);
      if (length === 0) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "The last date must be on or after the first." });
      }
      if (length > MAX_WAITLIST_WINDOW_DAYS) {
        // Past this it stops being a waitlist entry and becomes a standing
        // order — and the client will be offered slots they long since
        // forgot asking for.
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `That window is ${length} days. Keep it to ${MAX_WAITLIST_WINDOW_DAYS} or fewer so offers still make sense when they arrive.`,
        });
      }

      const wanted = input.petIds ?? (input.petId ? [input.petId] : []);
      if (wanted.length === 0) throw new TRPCError({ code: "BAD_REQUEST", message: "Choose at least one dog." });
      const { petId, extraPetIds } = splitEntryPets(wanted);
      const allIds = [petId, ...(extraPetIds ?? [])];
      const found = await db.select({ id: pets.id, name: pets.name, status: pets.status })
        .from(pets)
        .where(and(inArray(pets.id, allIds), eq(pets.clientId, input.clientId), eq(pets.tenantId, tenantId)));
      if (found.length !== allIds.length) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "One of those dogs is not on this client's record" });
      }
      const notBookable = departedBookingMessage(found);
      if (notBookable) throw new TRPCError({ code: "BAD_REQUEST", message: notBookable });
      const byId = new Map<number, string>(found.map((f: any) => [f.id, f.name]));
      const pet = { name: joinDogNames(allIds.map((id) => byId.get(id) ?? "")) };

      const [created] = await db.insert(waitlistEntries).values({
        tenantId, clientId: input.clientId, petId, extraPetIds,
        serviceType: input.serviceType ?? null,
        preferredStaffId: input.preferredStaffId ?? null,
        earliestDate: input.earliestDate, latestDate: input.latestDate,
        timeOfDay: input.timeOfDay, note: input.note || null,
        createdByUserId: ctx.user.id,
      });
      return { entryId: (created as any).insertId as number, petName: pet.name };
    }),

  /**
   * Put someone on the list who is not on file yet, usually a new
   * caller (Lauren, 08/12/2026: "can we add new clients on this
   * waitlist", ticket 0148). Saves the client and dog the way the
   * public waitlist form does, reusing a client whose phone or email is
   * already known, then adds the entry. Nothing is sent and no slot is
   * held.
   */
  joinNewClient: operationalProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      ...NEW_CLIENT_FIELDS,
      serviceType: z.string().max(40).optional(),
      preferredStaffId: z.number().optional(),
      earliestDate: DATE_KEY,
      latestDate: DATE_KEY,
      timeOfDay: z.enum(["any", "morning", "afternoon"]).default("any"),
      note: z.string().trim().max(500).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const tenantId = tenantOf(ctx, input);
      await assertTenant(db, ctx, tenantId);

      const length = windowLengthDays(input.earliestDate, input.latestDate);
      if (length === 0) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "The last date must be on or after the first." });
      }
      if (length > MAX_WAITLIST_WINDOW_DAYS) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `That window is ${length} days. Keep it to ${MAX_WAITLIST_WINDOW_DAYS} or fewer so offers still make sense when they arrive.`,
        });
      }
      if (input.preferredStaffId !== undefined) {
        const [groomer] = await db.select({ id: staff.id }).from(staff).where(and(
          eq(staff.id, input.preferredStaffId), eq(staff.tenantId, tenantId), eq(staff.isActive, true),
        )).limit(1);
        if (!groomer) throw new TRPCError({ code: "BAD_REQUEST", message: "That groomer is not on this salon's roster" });
      }

      const { clientId, petId } = await findOrCreateClientAndPet(db, tenantId, input);
      const [already] = await db.select({ id: waitlistEntries.id }).from(waitlistEntries).where(and(
        eq(waitlistEntries.tenantId, tenantId), eq(waitlistEntries.clientId, clientId),
        eq(waitlistEntries.petId, petId), eq(waitlistEntries.status, "active"),
      )).limit(1);
      if (already) {
        return { entryId: already.id as number, petName: input.petName, alreadyOn: true };
      }

      const [created] = await db.insert(waitlistEntries).values({
        tenantId, clientId, petId,
        serviceType: input.serviceType ?? null,
        preferredStaffId: input.preferredStaffId ?? null,
        earliestDate: input.earliestDate, latestDate: input.latestDate,
        timeOfDay: input.timeOfDay, note: input.note || null,
        createdByUserId: ctx.user.id,
      });
      return { entryId: (created as any).insertId as number, petName: input.petName, alreadyOn: false };
    }),


  /**
   * Change an entry somebody is already on.
   *
   * Andy, 05/11/2026: "If they have been added and anything changes,
   * give the function to edit waitlist options."
   *
   * Before this the only edit was delete-and-re-add, which loses the
   * created_at the offer ranking uses — so a client who widened their
   * dates by a day went to the back of the queue behind people who
   * asked after them. Same validation as join, deliberately: a window
   * that is nonsense is nonsense whenever it is typed.
   *
   * Only an ACTIVE entry can be edited. Reopening a fulfilled one by
   * editing it would put a dog back on the list after it was booked,
   * which is the thing the fulfilment rule exists to stop.
   */
  update: operationalProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      entryId: z.number(),
      serviceType: z.string().max(40).nullable().optional(),
      preferredStaffId: z.number().nullable().optional(),
      earliestDate: DATE_KEY,
      latestDate: DATE_KEY,
      timeOfDay: z.enum(["any", "morning", "afternoon"]),
      note: z.string().trim().max(500).nullable().optional(),
      /**
       * Which dogs are waiting (Andy, 11/11/2026: "add dog editing to the
       * waitlist"). Omitted = unchanged. Editing keeps created_at, so a
       * household adding a second dog keeps its place in the queue.
       */
      petIds: z.array(z.number().int().positive()).min(1).max(MAX_DOGS_PER_WAITLIST_ENTRY).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const tenantId = tenantOf(ctx, input);
      await assertTenant(db, ctx, tenantId);

      const length = windowLengthDays(input.earliestDate, input.latestDate);
      if (length === 0) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "The last date must be on or after the first." });
      }
      if (length > MAX_WAITLIST_WINDOW_DAYS) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `That window is ${length} days. Keep it to ${MAX_WAITLIST_WINDOW_DAYS} or fewer so offers still make sense when they arrive.`,
        });
      }

      const [existing] = await db.select({ id: waitlistEntries.id, status: waitlistEntries.status, clientId: waitlistEntries.clientId })
        .from(waitlistEntries)
        .where(and(eq(waitlistEntries.id, input.entryId), eq(waitlistEntries.tenantId, tenantId)))
        .limit(1);
      if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "That waitlist entry is gone" });
      if (existing.status !== "active") {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `That entry is ${existing.status}, so there is nothing waiting to change. Add them again if they want to go back on.`,
        });
      }

      // The dogs, checked the way join checks them: every one on this
      // client's record, none passed away or archived.
      let dogs: { petId: number; extraPetIds: number[] | null } | null = null;
      if (input.petIds) {
        dogs = splitEntryPets(input.petIds);
        const allIds = [dogs.petId, ...(dogs.extraPetIds ?? [])];
        const found = await db.select({ id: pets.id, name: pets.name, status: pets.status })
          .from(pets)
          .where(and(inArray(pets.id, allIds), eq(pets.clientId, existing.clientId), eq(pets.tenantId, tenantId)));
        if (found.length !== allIds.length) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "One of those dogs is not on this client's record" });
        }
        const notBookable = departedBookingMessage(found);
        if (notBookable) throw new TRPCError({ code: "BAD_REQUEST", message: notBookable });
      }

      await db.update(waitlistEntries)
        .set({
          ...(dogs ? { petId: dogs.petId, extraPetIds: dogs.extraPetIds } : {}),
          serviceType: input.serviceType ?? null,
          preferredStaffId: input.preferredStaffId ?? null,
          earliestDate: input.earliestDate,
          latestDate: input.latestDate,
          timeOfDay: input.timeOfDay,
          note: input.note || null,
          updatedAt: new Date(),
        })
        .where(and(eq(waitlistEntries.id, input.entryId), eq(waitlistEntries.tenantId, tenantId)));
      return { success: true };
    }),


  /**
   * Whether a client may add themselves, and who they can ask for.
   *
   * Its own switch, not the membership or online-booking one: asking to
   * be told when something comes up takes no slot and moves no money,
   * but it does create a client record from a public form.
   */
  publicOptions: publicProcedure
    .input(z.object({ tenantId: z.number().default(1) }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const tenantId = tenantOf(ctx, input);
      await requireWaitlistSignupEnabled(db, tenantId);

      const groomers = await db.select({ id: staff.id, name: staff.name })
        .from(staff)
        .where(and(eq(staff.tenantId, tenantId), eq(staff.isActive, true), eq(staff.onlineBookable, true)))
        .orderBy(asc(staff.name));

      return { groomers, maxWindowDays: MAX_WAITLIST_WINDOW_DAYS };
    }),

  /**
   * A client putting themselves on the list.
   *
   * Creates nothing a staff member would not have created on the phone:
   * the client record if they are new, the dog if it is not on file, and
   * one entry. No slot is held and nothing is charged — the salon still
   * chooses who to offer a freed slot to.
   */
  publicJoin: publicProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      ...NEW_CLIENT_FIELDS,
      preferredStaffId: z.number().optional(),
      earliestDate: DATE_KEY,
      latestDate: DATE_KEY,
      timeOfDay: z.enum(["any", "morning", "afternoon"]).default("any"),
      note: z.string().trim().max(500).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const tenantId = tenantOf(ctx, input);
      await requireWaitlistSignupEnabled(db, tenantId);

      const length = windowLengthDays(input.earliestDate, input.latestDate);
      if (length === 0) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "The last date must be on or after the first." });
      }
      if (length > MAX_WAITLIST_WINDOW_DAYS) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `Please keep the dates within ${MAX_WAITLIST_WINDOW_DAYS} days so we can still offer you something useful.`,
        });
      }

      if (input.preferredStaffId !== undefined) {
        const [groomer] = await db.select({ id: staff.id }).from(staff).where(and(
          eq(staff.id, input.preferredStaffId), eq(staff.tenantId, tenantId),
          eq(staff.isActive, true), eq(staff.onlineBookable, true),
        )).limit(1);
        if (!groomer) throw new TRPCError({ code: "BAD_REQUEST", message: "That groomer is not available at this salon" });
      }

      // Same identity rule as guest booking and membership sign-up: a
      // client the salon already knows must not become a second record.
      const found = await findOrCreateClientAndPet(db, tenantId, input);
      const client = { id: found.clientId };
      const petId = found.petId;

      const active = await db.select({ id: waitlistEntries.id, petId: waitlistEntries.petId })
        .from(waitlistEntries)
        .where(and(
          eq(waitlistEntries.tenantId, tenantId),
          eq(waitlistEntries.clientId, client.id),
          eq(waitlistEntries.status, "active"),
        ));

      // Submitting the form twice is the normal way this happens, not
      // abuse — a client who taps back and resubmits should not end up
      // on the list twice for the same dog.
      if (active.some((row: any) => row.petId === petId)) {
        return { ok: true as const, alreadyOn: true, petName: input.petName };
      }
      if (active.length >= MAX_ACTIVE_ENTRIES_PER_CLIENT) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `You're already on the waitlist for ${active.length} dogs. Please call us to add another.`,
        });
      }

      await db.insert(waitlistEntries).values({
        tenantId, clientId: client.id, petId,
        preferredStaffId: input.preferredStaffId ?? null,
        earliestDate: input.earliestDate, latestDate: input.latestDate,
        timeOfDay: input.timeOfDay, note: input.note || null,
        // Null: nobody on the salon side put them here.
        createdByUserId: null,
      });

      return { ok: true as const, alreadyOn: false, petName: input.petName };
    }),

  /** Everyone currently waiting, longest first. */
  listEntries: operationalProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      clientId: z.number().optional(),
      status: z.enum(["active", "fulfilled", "cancelled", "expired"]).default("active"),
    }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const tenantId = tenantOf(ctx, input);
      await assertTenant(db, ctx, tenantId);

      /*
       * Close anything that has been booked since it was last looked at.
       *
       * A reconciliation rather than a trigger — see waitlistSettle.ts.
       * Six code paths create an appointment and the Monday MoeGo sync
       * creates hundreds with raw SQL, so hooking each one means the
       * one added next is the one that forgets. Reading the list is the
       * one place that cannot be skipped.
       */
      await settleWaitlistEntries(db, tenantId, { clientId: input.clientId });

      const listed = await db.select({
        id: waitlistEntries.id,
        clientId: waitlistEntries.clientId,
        clientName: sql<string>`CONCAT(${clients.firstName}, ' ', ${clients.lastName})`,
        clientPhone: clients.phone,
        petId: waitlistEntries.petId,
        petName: pets.name,
        extraPetIds: waitlistEntries.extraPetIds,
        serviceType: waitlistEntries.serviceType,
        preferredStaffId: waitlistEntries.preferredStaffId,
        preferredStaffName: staff.name,
        earliestDate: waitlistEntries.earliestDate,
        latestDate: waitlistEntries.latestDate,
        timeOfDay: waitlistEntries.timeOfDay,
        note: waitlistEntries.note,
        status: waitlistEntries.status,
        createdAt: waitlistEntries.createdAt,
      })
        .from(waitlistEntries)
        .innerJoin(clients, eq(waitlistEntries.clientId, clients.id))
        .innerJoin(pets, eq(waitlistEntries.petId, pets.id))
        .leftJoin(staff, eq(waitlistEntries.preferredStaffId, staff.id))
        .where(and(
          eq(waitlistEntries.tenantId, tenantId),
          eq(waitlistEntries.status, input.status),
          input.clientId ? eq(waitlistEntries.clientId, input.clientId) : undefined,
        ))
        .orderBy(asc(waitlistEntries.createdAt));
      const withDogs = await withAllDogs(db, listed);
      // VIP beside member clients (server/vipMembers.ts).
      const vip = await loadVipMembers(db, tenantId, { clientIds: withDogs.map((e) => e.clientId) });
      return withDogs.map((e) => ({ ...e, clientIsVip: vip.clients.has(e.clientId) }));
    }),

  /** Take a client off the list. */
  remove: operationalProcedure
    .input(z.object({ tenantId: z.number().default(1), entryId: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const tenantId = tenantOf(ctx, input);
      await assertTenant(db, ctx, tenantId);
      await db.update(waitlistEntries)
        .set({ status: "cancelled", updatedAt: new Date() })
        .where(and(eq(waitlistEntries.id, input.entryId), eq(waitlistEntries.tenantId, tenantId)));
      return { success: true };
    }),

  /**
   * Who was waiting for a slot like this one.
   *
   * Called when a booking is cancelled. Matching happens here rather
   * than in SQL because the rules are a preference ladder, not a filter:
   * a different groomer still matches and is simply ranked lower.
   */
  matchesForSlot: operationalProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      staffId: z.number().nullable().optional(),
      scheduledStart: z.coerce.date(),
      serviceType: z.string().max(40).nullable().optional(),
    }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const tenantId = tenantOf(ctx, input);
      await assertTenant(db, ctx, tenantId);

      const open = await db.select({
        id: waitlistEntries.id,
        clientId: waitlistEntries.clientId,
        clientName: sql<string>`CONCAT(${clients.firstName}, ' ', ${clients.lastName})`,
        clientPhone: clients.phone,
        petId: waitlistEntries.petId,
        petName: pets.name,
        extraPetIds: waitlistEntries.extraPetIds,
        preferredStaffId: waitlistEntries.preferredStaffId,
        preferredStaffName: staff.name,
        earliestDate: waitlistEntries.earliestDate,
        latestDate: waitlistEntries.latestDate,
        timeOfDay: waitlistEntries.timeOfDay,
        serviceType: waitlistEntries.serviceType,
        note: waitlistEntries.note,
        createdAt: waitlistEntries.createdAt,
      })
        .from(waitlistEntries)
        .innerJoin(clients, eq(waitlistEntries.clientId, clients.id))
        .innerJoin(pets, eq(waitlistEntries.petId, pets.id))
        .leftJoin(staff, eq(waitlistEntries.preferredStaffId, staff.id))
        .where(and(
          eq(waitlistEntries.tenantId, tenantId),
          eq(waitlistEntries.status, "active"),
        ));

      const slot = {
        staffId: input.staffId ?? null,
        dateKey: brisbaneDateKey(input.scheduledStart),
        startMinutes: brisbaneMinutes(input.scheduledStart),
        serviceType: input.serviceType ?? null,
      };

      const matched = (await withAllDogs(db, open))
        .map((entry: any) => ({ entry, result: matchesSlot(entry, slot) }))
        .filter((row: any) => row.result.matches)
        .map((row: any) => ({ ...row.entry, exactGroomer: row.result.exactGroomer }));

      return rankMatches(matched);
    }),

  /**
   * Text one or more waiting clients about a freed slot.
   *
   * Several at once is the normal case: a slot two days out offered to
   * one person who is at work goes unfilled. They are all told it is
   * first-come, and the claim they make is a request the salon decides.
   */
  offer: operationalProcedure
    .input(z.object({
      tenantId: z.number().default(1),
      entryIds: z.array(z.number()).min(1).max(10),
      staffId: z.number().nullable().optional(),
      scheduledStart: z.coerce.date(),
      durationMinutes: z.number().int().min(15).max(480),
      serviceType: z.string().max(40).nullable().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const tenantId = tenantOf(ctx, input);
      await assertTenant(db, ctx, tenantId);

      if (input.scheduledStart.getTime() <= Date.now()) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "That slot is in the past." });
      }

      const [salon] = await db.select({ name: tenants.name }).from(tenants).where(eq(tenants.id, tenantId)).limit(1);
      const rawEntries = await db.select({
        id: waitlistEntries.id, clientId: waitlistEntries.clientId,
        phone: clients.phone, petId: waitlistEntries.petId, petName: pets.name,
        extraPetIds: waitlistEntries.extraPetIds, status: waitlistEntries.status,
      })
        .from(waitlistEntries)
        .innerJoin(clients, eq(waitlistEntries.clientId, clients.id))
        .innerJoin(pets, eq(waitlistEntries.petId, pets.id))
        .where(and(
          eq(waitlistEntries.tenantId, tenantId),
          inArray(waitlistEntries.id, input.entryIds),
        ));
      // "a spot for Zoey & Max" — one text names every dog on the entry.
      const entries = await withAllDogs(db, rawEntries);

      const label = whenLabel(input.scheduledStart);
      const sent: Array<{ entryId: number; offerId: number; smsSent: boolean; error: string | null }> = [];

      for (const entry of entries) {
        if (entry.status !== "active") continue;
        if (!entry.phone?.trim()) {
          sent.push({ entryId: entry.id, offerId: 0, smsSent: false, error: "No mobile number on file" });
          continue;
        }
        const { token, tokenHash, expiresAt } = createWaitlistToken();
        const [created] = await db.insert(waitlistOffers).values({
          tenantId, entryId: entry.id,
          staffId: input.staffId ?? null,
          scheduledStart: input.scheduledStart,
          durationMinutes: input.durationMinutes,
          serviceType: input.serviceType ?? null,
          tokenHash, offeredByUserId: ctx.user.id, expiresAt,
        });
        const offerId = (created as any).insertId as number;

        const body = waitlistOfferSms({
          salonName: salon?.name ?? "Your groomer",
          petName: entry.petName,
          whenLabel: label,
          url: waitlistOfferUrl(await getSalonClientBaseUrl(tenantId), token),
        });
        const result = await sendSms(entry.phone, body, { tenantId, trigger: "staff" });
        // Logged either way, so the conversation shows the salon tried
        // and a failure is visible rather than silent.
        await db.insert(smsLogs).values({
          tenantId, clientId: entry.clientId, toNumber: entry.phone, body,
          twilioSid: result.sid, status: result.success ? "sent" : "failed",
          type: "custom", direction: "outbound", errorMessage: result.error,
        });
        sent.push({ entryId: entry.id, offerId, smsSent: result.success, error: result.error ?? null });
      }

      return { offered: sent.length, results: sent, whenLabel: label };
    }),

  /** The client's page, reached by the token in their text. */
  getOffer: publicProcedure
    .input(z.object({ token: z.string().regex(/^[0-9a-f]{32}$/) }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });

      const [row] = await db.select({
        id: waitlistOffers.id,
        status: waitlistOffers.status,
        expiresAt: waitlistOffers.expiresAt,
        scheduledStart: waitlistOffers.scheduledStart,
        durationMinutes: waitlistOffers.durationMinutes,
        staffName: staff.name,
        petId: waitlistEntries.petId,
        petName: pets.name,
        extraPetIds: waitlistEntries.extraPetIds,
        clientFirstName: clients.firstName,
        salonName: tenants.name,
      })
        .from(waitlistOffers)
        .innerJoin(waitlistEntries, eq(waitlistOffers.entryId, waitlistEntries.id))
        .innerJoin(clients, eq(waitlistEntries.clientId, clients.id))
        .innerJoin(pets, eq(waitlistEntries.petId, pets.id))
        .innerJoin(tenants, eq(waitlistOffers.tenantId, tenants.id))
        .leftJoin(staff, eq(waitlistOffers.staffId, staff.id))
        .where(eq(waitlistOffers.tokenHash, hashWaitlistToken(input.token)))
        .limit(1);

      // An unknown token and a dead one read the same, so the page cannot
      // be used to find live offers.
      if (!row) return { ok: false as const, message: "This link is not valid. Please contact the salon." };
      const state = offerState(row);
      if (!state.ok) return { ok: false as const, message: state.message, reason: state.reason };

      const [named] = await withAllDogs(db, [row]);
      return {
        ok: true as const,
        firstName: row.clientFirstName,
        petName: named.petName,
        salonName: row.salonName,
        staffName: row.staffName,
        whenLabel: whenLabel(new Date(row.scheduledStart)),
        durationMinutes: row.durationMinutes,
        expiresAt: row.expiresAt,
      };
    }),

  /** "Yes please." A request, not a booking — see the file header. */
  claim: publicProcedure
    .input(z.object({ token: z.string().regex(/^[0-9a-f]{32}$/) }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });

      const [offer] = await db.select({
        id: waitlistOffers.id, status: waitlistOffers.status, expiresAt: waitlistOffers.expiresAt,
      }).from(waitlistOffers)
        .where(eq(waitlistOffers.tokenHash, hashWaitlistToken(input.token)))
        .limit(1);
      if (!offer) throw new TRPCError({ code: "NOT_FOUND", message: "This link is not valid. Please contact the salon." });

      const state = offerState(offer);
      if (!state.ok) throw new TRPCError({ code: "BAD_REQUEST", message: state.message });

      // Guarded on `offered`, so two taps in quick succession write once.
      await db.update(waitlistOffers)
        .set({ status: "claimed", claimedAt: new Date() })
        .where(and(eq(waitlistOffers.id, offer.id), eq(waitlistOffers.status, "offered")));

      return { ok: true, message: "Thanks — the salon will confirm shortly." };
    }),

  /** Claims waiting on somebody, newest first. */
  listClaims: operationalProcedure
    .input(z.object({ tenantId: z.number().default(1) }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const tenantId = tenantOf(ctx, input);
      await assertTenant(db, ctx, tenantId);

      return db.select({
        offerId: waitlistOffers.id,
        entryId: waitlistOffers.entryId,
        scheduledStart: waitlistOffers.scheduledStart,
        durationMinutes: waitlistOffers.durationMinutes,
        staffId: waitlistOffers.staffId,
        staffName: staff.name,
        serviceType: waitlistOffers.serviceType,
        claimedAt: waitlistOffers.claimedAt,
        clientId: waitlistEntries.clientId,
        clientName: sql<string>`CONCAT(${clients.firstName}, ' ', ${clients.lastName})`,
        petId: waitlistEntries.petId,
        petName: pets.name,
      })
        .from(waitlistOffers)
        .innerJoin(waitlistEntries, eq(waitlistOffers.entryId, waitlistEntries.id))
        .innerJoin(clients, eq(waitlistEntries.clientId, clients.id))
        .innerJoin(pets, eq(waitlistEntries.petId, pets.id))
        .leftJoin(staff, eq(waitlistOffers.staffId, staff.id))
        .where(and(
          eq(waitlistOffers.tenantId, tenantId),
          eq(waitlistOffers.status, "claimed"),
        ))
        .orderBy(desc(waitlistOffers.claimedAt));
    }),

  /**
   * Give the slot to this client.
   *
   * Books the appointment, closes their waitlist entry, and declines
   * every other claim on the same slot — which is the case this whole
   * design exists for, since one slot goes to several people.
   */
  approveClaim: operationalProcedure
    .input(z.object({ tenantId: z.number().default(1), offerId: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const tenantId = tenantOf(ctx, input);
      await assertTenant(db, ctx, tenantId);

      const [offer] = await db.select({
        id: waitlistOffers.id, entryId: waitlistOffers.entryId, status: waitlistOffers.status,
        staffId: waitlistOffers.staffId, scheduledStart: waitlistOffers.scheduledStart,
        durationMinutes: waitlistOffers.durationMinutes, serviceType: waitlistOffers.serviceType,
        clientId: waitlistEntries.clientId, petId: waitlistEntries.petId,
        extraPetIds: waitlistEntries.extraPetIds,
      })
        .from(waitlistOffers)
        .innerJoin(waitlistEntries, eq(waitlistOffers.entryId, waitlistEntries.id))
        .where(and(eq(waitlistOffers.id, input.offerId), eq(waitlistOffers.tenantId, tenantId)))
        .limit(1);
      if (!offer) throw new TRPCError({ code: "NOT_FOUND", message: "That offer is not available to this salon" });
      if (offer.status !== "claimed") {
        throw new TRPCError({ code: "BAD_REQUEST", message: `This offer is ${offer.status}, not waiting on a decision.` });
      }

      const start = new Date(offer.scheduledStart);
      const end = new Date(start.getTime() + offer.durationMinutes * 60_000);

      // The slot was free when it was offered; a day may have passed.
      // Checked again here because this is the moment it gets taken.
      if (offer.staffId) {
        const [clash] = await db.select({ id: appointments.id }).from(appointments).where(and(
          eq(appointments.tenantId, tenantId),
          eq(appointments.staffId, offer.staffId),
          ne(appointments.workflowState, "cancelled"),
          ne(appointments.status, "cancelled"),
          sql`${appointments.scheduledStart} < ${end}`,
          sql`${appointments.scheduledEnd} > ${start}`,
        )).limit(1);
        if (clash) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "That time has been booked since the offer went out. Decline this one and offer another slot.",
          });
        }
      }

      /* An offer can sit for days before it is accepted, and the dog can
         be recorded as passed away in between. */
      // Every dog on the entry is booked into the slot (11/11/2026).
      const offerPetIds = entryPetIds(offer.petId, offer.extraPetIds);
      const offerPets = await db.select({ id: pets.id, name: pets.name, status: pets.status })
        .from(pets).where(inArray(pets.id, offerPetIds));
      const offerDeparted = offerPets.length > 0 ? departedBookingMessage(offerPets) : null;
      if (offerDeparted) throw new TRPCError({ code: "BAD_REQUEST", message: offerDeparted });

      /*
       * Link the booking to the plan that covers it, 07/11/2026.
       *
       * This was the one appointment-insert path that set no
       * membershipId. Nobody was overcharged — the price is left unset
       * below, which is the safe direction — but the groom was invisible
       * to everything that counts work against a plan, because those
       * queries filter on membership_id being present. A member booked
       * off the waitlist simply did not appear to have been groomed
       * under their membership.
       *
       * Same helper the calendar and rebook paths use, so the three
       * agree on which dogs a plan covers — including the second dog of
       * an "x2" plan, which is the case that has caught this out before.
       */
      const coverage = await getAppointmentMembershipCoverage(
        db, tenantId, offer.clientId, offerPetIds,
        (offer.serviceType ?? "classic_groom") as any,
      );

      /*
       * One booking per dog per day. A dog taken off the waitlist into a
       * freed slot must not already be in that day — the offer was made
       * earlier and the dog may have been booked in between.
       * See shared/duplicateBooking.ts.
       */
      await assertDogsNotAlreadyBookedThatDay(db, {
        tenantId,
        petIds: offerPetIds,
        at: start,
      });

      // One appointment per dog, all in the same slot with the same
      // groomer — the shape a family booking made on the calendar has.
      const createdIds: number[] = [];
      for (const petId of offerPetIds) {
        const [created] = await db.insert(appointments).values({
          tenantId, clientId: offer.clientId, petId,
          staffId: offer.staffId,
          serviceType: (offer.serviceType ?? "classic_groom") as any,
          scheduledStart: start, scheduledEnd: end,
          trackerToken: nanoid(32),
          workflowState: "scheduled", status: "confirmed",
          membershipId: coverage.membershipByPetId[petId]?.id ?? null,
          // Price deliberately unset: a membership dog's groom carries none
          // and a casual one is priced at booking. Staff set it on the card
          // rather than this guessing. Unchanged — only the LINK to the
          // plan was missing, not the pricing.
        });
        createdIds.push((created as any).insertId as number);
      }
      const appointmentId = createdIds[0];

      await db.update(waitlistOffers).set({
        status: "approved", appointmentId,
        decidedByUserId: ctx.user.id, decidedAt: new Date(),
      }).where(and(eq(waitlistOffers.id, offer.id), eq(waitlistOffers.status, "claimed")));

      await db.update(waitlistEntries).set({
        status: "fulfilled", fulfilledAppointmentId: appointmentId, updatedAt: new Date(),
      }).where(eq(waitlistEntries.id, offer.entryId));

      // Everyone else offered this exact slot. They tapped "yes please"
      // and would otherwise never hear back.
      const rawLosers = await db.select({
        id: waitlistOffers.id, clientId: waitlistEntries.clientId,
        phone: clients.phone, petId: waitlistEntries.petId, petName: pets.name,
        extraPetIds: waitlistEntries.extraPetIds, status: waitlistOffers.status,
      })
        .from(waitlistOffers)
        .innerJoin(waitlistEntries, eq(waitlistOffers.entryId, waitlistEntries.id))
        .innerJoin(clients, eq(waitlistEntries.clientId, clients.id))
        .innerJoin(pets, eq(waitlistEntries.petId, pets.id))
        .where(and(
          eq(waitlistOffers.tenantId, tenantId),
          eq(waitlistOffers.scheduledStart, start),
          ne(waitlistOffers.id, offer.id),
          inArray(waitlistOffers.status, ["offered", "claimed"]),
        ));
      const losers = await withAllDogs(db, rawLosers);

      let told = 0;
      for (const loser of losers) {
        await db.update(waitlistOffers).set({
          status: "declined", decidedByUserId: ctx.user.id, decidedAt: new Date(),
        }).where(eq(waitlistOffers.id, loser.id));

        // Only the ones who actually asked for it get a text. Telling
        // somebody who never opened the link that they missed out is a
        // message about nothing, and it costs a segment.
        if (loser.status === "claimed" && loser.phone?.trim()) {
          const body = `Sorry — that spot for ${loser.petName} has gone to another client. You're still on the waitlist.`;
          const result = await sendSms(loser.phone, body, { tenantId, trigger: "automated", type: "waitlist_missed" });
          if (!result.blocked) {
            await db.insert(smsLogs).values({
              tenantId, clientId: loser.clientId, toNumber: loser.phone, body,
              twilioSid: result.sid, status: result.success ? "sent" : "failed",
              type: "custom", direction: "outbound", errorMessage: result.error,
            });
            told++;
          }
        }
      }

      return { success: true, appointmentId, appointmentIds: createdIds, declinedOthers: losers.length, toldOthers: told };
    }),

  /** Turn a claim down without giving the slot to anybody. */
  declineClaim: operationalProcedure
    .input(z.object({ tenantId: z.number().default(1), offerId: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const tenantId = tenantOf(ctx, input);
      await assertTenant(db, ctx, tenantId);
      await db.update(waitlistOffers).set({
        status: "declined", decidedByUserId: ctx.user.id, decidedAt: new Date(),
      }).where(and(
        eq(waitlistOffers.id, input.offerId),
        eq(waitlistOffers.tenantId, tenantId),
        inArray(waitlistOffers.status, ["offered", "claimed"]),
      ));
      return { success: true };
    }),
});
