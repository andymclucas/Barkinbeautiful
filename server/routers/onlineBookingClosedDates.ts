/**
 * Closed days in online booking: closed to new clients (ticket 0166) or
 * closed to everyone (22/12/2026). The rule is in
 * shared/newClientClosedDates.ts and enforced by
 * server/newClientClosedDates.ts on every online booking path.
 *
 * list/add/remove are protectedProcedure: owners and admins run the
 * booking controls, the same as onlineBooking.updateSettings.
 * forBookingPage and closedForBookingPage are public: the /book page shows
 * a message on those days, and the dates themselves are not private.
 */
import { z } from "zod";
import { and, eq, inArray } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { router, protectedProcedure, publicProcedure, requireCallerTenant, tenantOf } from "../_core/trpc";
import { getDb } from "../db";
import { onlineBookingClosedDates } from "../../drizzle/schema";
import { brisbaneDateKey } from "@shared/localDateTime";
import { CLOSED_TO, isDateKey, upcomingClosedDates, upcomingClosedDays } from "@shared/newClientClosedDates";
import { closedDatesFor, closedDaysFor } from "../newClientClosedDates";

const dateKey = z.string().refine(isDateKey, "Pick a date");

export const onlineBookingClosedDatesRouter = router({
  list: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return [];
    return upcomingClosedDays(await closedDaysFor(db, requireCallerTenant(ctx)), brisbaneDateKey());
  }),

  /** Adds the days, or changes who an already-closed day is closed to. */
  add: protectedProcedure
    .input(z.object({ dates: z.array(dateKey).min(1).max(60), closedTo: z.enum(CLOSED_TO).default("new_clients") }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const tenantId = requireCallerTenant(ctx);
      const existing = new Map((await closedDaysFor(db, tenantId)).map((d) => [d.date, d.closedTo]));
      const wanted = [...new Set(input.dates)];
      const fresh = wanted.filter((d) => !existing.has(d));
      const changed = wanted.filter((d) => existing.has(d) && existing.get(d) !== input.closedTo);
      if (fresh.length) {
        const userId = ctx.user?.id ? Number(ctx.user.id) : null;
        await db.insert(onlineBookingClosedDates).values(fresh.map((date) => ({ tenantId, date, closedTo: input.closedTo, createdByUserId: userId })));
      }
      if (changed.length) {
        await db.update(onlineBookingClosedDates).set({ closedTo: input.closedTo })
          .where(and(eq(onlineBookingClosedDates.tenantId, tenantId), inArray(onlineBookingClosedDates.date, changed)));
      }
      return { added: fresh.length, changed: changed.length };
    }),

  remove: protectedProcedure
    .input(z.object({ dates: z.array(dateKey).min(1).max(60) }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const tenantId = requireCallerTenant(ctx);
      await db.delete(onlineBookingClosedDates)
        .where(and(eq(onlineBookingClosedDates.tenantId, tenantId), inArray(onlineBookingClosedDates.date, input.dates)));
      return { removed: input.dates.length };
    }),

  /** Days closed to new clients only. */
  forBookingPage: publicProcedure
    .input(z.object({ tenantId: z.number().int().positive().default(1) }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return [];
      return upcomingClosedDates(await closedDatesFor(db, tenantOf(ctx, input)), brisbaneDateKey());
    }),

  /** Days closed to everyone online. */
  closedForBookingPage: publicProcedure
    .input(z.object({ tenantId: z.number().int().positive().default(1) }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return [];
      return upcomingClosedDays(await closedDaysFor(db, tenantOf(ctx, input)), brisbaneDateKey())
        .filter((d) => d.closedTo === "everyone").map((d) => d.date);
    }),
});
