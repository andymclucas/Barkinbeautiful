/**
 * Days closed to new clients in online booking (ticket 0166). The rule is
 * in shared/newClientClosedDates.ts and enforced by
 * server/newClientClosedDates.ts on every online booking path.
 *
 * list/add/remove are protectedProcedure: owners and admins run the
 * booking controls, the same as onlineBooking.updateSettings.
 * forBookingPage is public: the /book page shows the message on those
 * days, and the dates themselves are not private.
 */
import { z } from "zod";
import { and, eq, inArray } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { router, protectedProcedure, publicProcedure, requireCallerTenant, tenantOf } from "../_core/trpc";
import { getDb } from "../db";
import { onlineBookingClosedDates } from "../../drizzle/schema";
import { brisbaneDateKey } from "@shared/localDateTime";
import { isDateKey, upcomingClosedDates } from "@shared/newClientClosedDates";
import { closedDatesFor } from "../newClientClosedDates";

const dateKey = z.string().refine(isDateKey, "Pick a date");

export const onlineBookingClosedDatesRouter = router({
  list: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return [];
    return upcomingClosedDates(await closedDatesFor(db, requireCallerTenant(ctx)), brisbaneDateKey());
  }),

  add: protectedProcedure
    .input(z.object({ dates: z.array(dateKey).min(1).max(60) }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const tenantId = requireCallerTenant(ctx);
      const existing = new Set(await closedDatesFor(db, tenantId));
      const fresh = [...new Set(input.dates)].filter(d => !existing.has(d));
      if (fresh.length) {
        const userId = ctx.user?.id ? Number(ctx.user.id) : null;
        await db.insert(onlineBookingClosedDates).values(fresh.map(date => ({ tenantId, date, createdByUserId: userId })));
      }
      return { added: fresh.length };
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

  forBookingPage: publicProcedure
    .input(z.object({ tenantId: z.number().int().positive().default(1) }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return [];
      return upcomingClosedDates(await closedDatesFor(db, tenantOf(ctx, input)), brisbaneDateKey());
    }),
});
