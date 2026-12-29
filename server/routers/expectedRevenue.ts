/**
 * Expected revenue for a period, against the salon's weekly target.
 * Fix desk 0200 (Lauren, 29/12/2026). The rule itself is
 * shared/expectedRevenue.ts; this only gathers its inputs.
 *
 * Reading uses protectedProcedure, the same as every other figure on the
 * Analytics page (owner and admin surface, never restricted staff). Setting
 * the target is the owner's decision, so it goes through canAdministerStaff.
 */
import { z } from "zod";
import { and, eq, gte, lt, notInArray, sql } from "drizzle-orm";
import { router, protectedProcedure, tenantOf } from "../_core/trpc";
import { getDb } from "../db";
import { appointments, memberships, tenants } from "../../drizzle/schema";
import { excludeTestPets } from "../testPets";
import { canAdministerStaff } from "@shared/staffAdministrators";
import { daysInRange } from "@shared/revenueTargets";
import { expectedRevenue } from "@shared/expectedRevenue";

const dateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD");

/** Brisbane midnight (UTC+10, no daylight saving) as the UTC instant. */
function brisbaneMidnightUtc(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d - 1, 14, 0, 0, 0));
}

function keyToUtcDay(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export const TARGET_DENIED =
  "Only the salon owner can set the weekly revenue target.";

export const expectedRevenueRouter = router({
  get: protectedProcedure
    .input(
      z.object({
        tenantId: z.number().default(1),
        fromKey: dateKey,
        toKey: dateKey,
      })
    )
    .query(async ({ input, ctx }) => {
      const tenantId = tenantOf(ctx, input);
      const days = daysInRange(
        keyToUtcDay(input.fromKey),
        keyToUtcDay(input.toKey)
      );
      const canSetTarget = canAdministerStaff(ctx.user);
      const db = await getDb();
      if (!db)
        return {
          ...expectedRevenue({
            bookedTotal: 0,
            membershipWeekly: 0,
            days,
            weeklyTarget: null,
          }),
          days,
          weeklyTarget: null,
          bookings: 0,
          unpriced: 0,
          canSetTarget,
        };

      const start = brisbaneMidnightUtc(input.fromKey);
      // The day AFTER toKey, so the last day is counted whole.
      const end = new Date(
        brisbaneMidnightUtc(input.toKey).getTime() + 86_400_000
      );

      const [booked] = await db
        .select({
          total: sql<string>`COALESCE(SUM(${appointments.price}), 0)`,
          bookings: sql<number>`COUNT(*)`,
          unpriced: sql<number>`COALESCE(SUM(CASE WHEN ${appointments.price} IS NULL THEN 1 ELSE 0 END), 0)`,
        })
        .from(appointments)
        .where(
          and(
            eq(appointments.tenantId, tenantId),
            notInArray(appointments.status, ["cancelled", "no_show"]),
            gte(appointments.scheduledStart, start),
            lt(appointments.scheduledStart, end),
            excludeTestPets(appointments.petId, tenantId)
          )
        );

      const roster = await db
        .select({
          pricePerCycle: memberships.pricePerCycle,
          billingCycleWeeks: memberships.billingCycleWeeks,
        })
        .from(memberships)
        .where(
          and(
            eq(memberships.tenantId, tenantId),
            eq(memberships.status, "active"),
            eq(memberships.isTest, false)
          )
        );
      let membershipWeekly = 0;
      for (const m of roster) {
        const price = parseFloat(m.pricePerCycle ?? "0");
        const weeks = m.billingCycleWeeks ?? 1;
        membershipWeekly += weeks > 0 ? price / weeks : price;
      }

      const [t] = await db
        .select({ weeklyRevenueTarget: tenants.weeklyRevenueTarget })
        .from(tenants)
        .where(eq(tenants.id, tenantId))
        .limit(1);
      const weeklyTarget =
        t?.weeklyRevenueTarget != null ? Number(t.weeklyRevenueTarget) : null;

      return {
        ...expectedRevenue({
          bookedTotal: Number(booked?.total ?? 0),
          membershipWeekly,
          days,
          weeklyTarget,
        }),
        days,
        weeklyTarget,
        bookings: Number(booked?.bookings ?? 0),
        unpriced: Number(booked?.unpriced ?? 0),
        canSetTarget,
      };
    }),

  setTarget: protectedProcedure
    .input(
      z.object({
        tenantId: z.number().default(1),
        weeklyTarget: z.number().nonnegative().max(10_000_000).nullable(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      if (!canAdministerStaff(ctx.user)) throw new Error(TARGET_DENIED);
      const db = await getDb();
      if (!db) throw new Error("Database unavailable");
      const value =
        input.weeklyTarget == null || input.weeklyTarget === 0
          ? null
          : input.weeklyTarget.toFixed(2);
      await db
        .update(tenants)
        .set({ weeklyRevenueTarget: value })
        .where(eq(tenants.id, tenantOf(ctx, input)));
      return { weeklyTarget: value == null ? null : Number(value) };
    }),
});
