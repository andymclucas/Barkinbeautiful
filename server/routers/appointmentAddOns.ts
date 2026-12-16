/**
 * Add-ons done on an appointment.
 *
 * `operationalProcedure` throughout: the person who shaves a matted coat
 * or empties a dog's glands is the groomer, and they are exactly who
 * should be recording it. `protectedProcedure` would reject restricted
 * staff accounts and leave the salon floor unable to log the work they
 * just did.
 *
 * Prices are copied from the catalogue at the moment the add-on is
 * recorded, never joined. See the 0082 migration: a catalogue price is a
 * price list and it moves; an invoice is what was charged on the day.
 */
import { z } from "zod";
import { and, asc, eq, gt, inArray, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { router, operationalProcedure, protectedProcedure, tenantOf } from "../_core/trpc";
import { getDb } from "../db";
import { appointmentAddOns, appointments, pricingServices, retailProducts, staff } from "../../drizzle/schema";
import { requireApprovedStaffAppointmentAccess } from "../staffAccess";
import { memberDiscountForNewLine } from "../memberLineDiscount";
import { validateLineDiscount, MAX_DISCOUNT_REASON } from "../../shared/lineDiscount";
import { describeStockWarning, isRetailLine, stockAfterSale } from "../../shared/retailSale";
import { addOnRequiresManualPrice, addOnsTotal } from "../../shared/appointmentAddOns";
import { DAYCARE_FREE_SESSION_MS, daycareOverstay, daycareOverstayLabel } from "../../shared/daycareOverstay";

/** The salon's daycare extra (Barkin' Beautiful: "Daycare (per session)", priced each time). */
async function daycareService(db: any, tenantId: number) {
  const rows = await db.select({ id: pricingServices.id, name: pricingServices.name })
    .from(pricingServices)
    .where(and(eq(pricingServices.tenantId, tenantId), eq(pricingServices.catalogueType, "add_on"), eq(pricingServices.isActive, true)));
  return rows.find((r: any) => /daycare/i.test(r.name)) ?? null;
}
import { carriesToRepeats, extrasCarriedToRepeat, seriesBookingsNeedingExtra, type CarriedExtra } from "../../shared/repeatBookingExtras";

export const appointmentAddOnsRouter = router({
  /** The add-ons the salon offers, for the picker. */
  catalogue: operationalProcedure
    .input(z.object({ tenantId: z.number().int().positive().default(1) }).optional())
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return [];
      return db.select({
        id: pricingServices.id,
        name: pricingServices.name,
        code: pricingServices.code,
        priceMode: pricingServices.priceMode,
        priceAud: pricingServices.priceAud,
        priceMaxAud: pricingServices.priceMaxAud,
        description: pricingServices.description,
      }).from(pricingServices).where(and(
        eq(pricingServices.tenantId, tenantOf(ctx, input) ?? 1),
        eq(pricingServices.catalogueType, "add_on"),
        eq(pricingServices.isActive, true),
      )).orderBy(asc(pricingServices.sortOrder), asc(pricingServices.name));
    }),

  /** What has been added to this appointment, and what it comes to. */
  list: operationalProcedure
    .input(z.object({ tenantId: z.number().int().positive().default(1), appointmentId: z.number() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) return { addOns: [], total: "0.00" };
      await requireApprovedStaffAppointmentAccess(db, ctx, input.appointmentId);

      const addOns = await db.select().from(appointmentAddOns).where(and(
        eq(appointmentAddOns.tenantId, tenantOf(ctx, input)),
        eq(appointmentAddOns.appointmentId, input.appointmentId),
      )).orderBy(asc(appointmentAddOns.id));

      return {
        addOns,
        total: addOnsTotal(addOns),
        /** Later bookings for this dog in the same repeat series. Drives "Add to later bookings". */
        laterInSeries: await countLaterInSeries(db, ctx.user, tenantOf(ctx, input), input.appointmentId),
      };
    }),

  /**
   * Put one extra onto every later booking in the series.
   *
   * Lauren, 14/11/2026: free teeth brushing on a fortnightly groom had to
   * be re-added, discount and all, on each booking. A series made from
   * now on carries its extras (see copyExtrasToRepeats); this is for the
   * series that already exists.
   *
   * protectedProcedure, unlike everything else here: the rest of this
   * router records work on the dog in front of you, which is the
   * groomer's job. This writes lines onto the bills of bookings months
   * away, usually somebody else's, and is a front-desk decision.
   */
  addToSeries: protectedProcedure
    .input(z.object({ tenantId: z.number().int().positive().default(1), id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Database unavailable" });
      const tenantId = tenantOf(ctx, input);

      const [line] = await db.select().from(appointmentAddOns).where(and(
        eq(appointmentAddOns.id, input.id),
        eq(appointmentAddOns.tenantId, tenantId),
      )).limit(1);
      if (!line) throw new TRPCError({ code: "NOT_FOUND", message: "That extra is no longer on the booking" });
      if (!carriesToRepeats(line)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Shop items are sold on the day and are not repeated" });
      }

      const later = await laterSeriesBookings(db, tenantId, line.appointmentId);
      if (later.length === 0) return { success: true, name: line.name as string, added: 0 };

      const [copy] = extrasCarriedToRepeat([line]);
      /* One transaction, with the "already has it" read inside it: all the
         later bookings get the extra or none do, and a second press that
         lands while the first is writing finds its rows rather than
         doubling them. */
      const added = await db.transaction(async (tx: any) => {
        const has = await tx.select({ appointmentId: appointmentAddOns.appointmentId }).from(appointmentAddOns).where(and(
          eq(appointmentAddOns.tenantId, tenantId),
          eq(appointmentAddOns.pricingServiceId, line.pricingServiceId as number),
          inArray(appointmentAddOns.appointmentId, later.map((b) => b.id)),
        ));
        const targets = later.filter((b) => !has.some((h: { appointmentId: number }) => h.appointmentId === b.id));
        if (targets.length > 0) {
          await tx.insert(appointmentAddOns).values(targets.map((target) => ({
            ...copy,
            tenantId,
            appointmentId: target.id,
            createdByUserId: ctx.user?.id ?? null,
          })));
        }
        return targets.length;
      });
      return { success: true, name: line.name as string, added };
    }),

  add: operationalProcedure
    .input(z.object({
      tenantId: z.number().int().positive().default(1),
      appointmentId: z.number(),
      pricingServiceId: z.number(),
      quantity: z.number().int().min(1).max(20).default(1),
      /** Required for a quoted add-on, which has no list price to copy. */
      unitPrice: z.number().min(0).max(10000).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Database unavailable" });
      await requireApprovedStaffAppointmentAccess(db, ctx, input.appointmentId);

      const [service] = await db.select().from(pricingServices).where(and(
        eq(pricingServices.id, input.pricingServiceId),
        eq(pricingServices.tenantId, tenantOf(ctx, input)),
        eq(pricingServices.catalogueType, "add_on"),
      )).limit(1);
      if (!service) throw new TRPCError({ code: "NOT_FOUND", message: "That add-on is not in the catalogue" });

      // A quoted add-on carries no list price. Recording one at $0
      // because nobody typed a figure is work given away, so it is
      // refused rather than guessed.
      const needsPrice = addOnRequiresManualPrice(service.priceMode);
      if (needsPrice && input.unitPrice === undefined) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `${service.name} is priced per dog — enter the agreed amount`,
        });
      }

      const unitPrice = input.unitPrice !== undefined
        ? input.unitPrice.toFixed(2)
        : (service.priceAud ?? "0.00");

      // Members: 10% off a daycare extra (shared/memberLineDiscount).
      const memberDiscount = await memberDiscountForNewLine(db, tenantOf(ctx, input), input.appointmentId, { name: service.name, unitPrice });
      await db.insert(appointmentAddOns).values({
        tenantId: tenantOf(ctx, input),
        appointmentId: input.appointmentId,
        pricingServiceId: service.id,
        // Snapshots, so a rename or a price rise never changes a past bill.
        name: service.name,
        unitPrice,
        quantity: input.quantity,
        createdByUserId: ctx.user?.id ?? null,
        ...memberDiscount,
      });

      return { success: true, name: service.name, unitPrice };
    }),

  /**
   * Daycare after the 4-hour session, suggested at pickup (ticket 0109,
   * Andy 30/11/2026: "Suggest at pickup"; rule in shared/daycareOverstay.ts).
   *
   * Worked out from the booking time to NOW, because it is asked as the
   * dog is being marked out. Staff choose to add it: the groomer running
   * behind is theirs to judge, and the agreement says that is not charged.
   */
  daycareOverstay: operationalProcedure
    .input(z.object({ tenantId: z.number().int().positive().default(1), appointmentId: z.number() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) return null;
      await requireApprovedStaffAppointmentAccess(db, ctx, input.appointmentId);
      const tenantId = tenantOf(ctx, input);
      const [appt] = await db.select({ scheduledStart: appointments.scheduledStart })
        .from(appointments).where(and(eq(appointments.id, input.appointmentId), eq(appointments.tenantId, tenantId))).limit(1);
      if (!appt) return null;
      const overstay = daycareOverstay({ scheduledStart: appt.scheduledStart, pickedUpAt: Date.now(), dogs: 1 });
      if (!overstay) return null;
      const service = await daycareService(db, tenantId);
      const already = service
        ? (await db.select({ id: appointmentAddOns.id }).from(appointmentAddOns).where(and(
          eq(appointmentAddOns.appointmentId, input.appointmentId), eq(appointmentAddOns.pricingServiceId, service.id),
        )).limit(1)).length > 0
        : false;
      return { ...overstay, label: daycareOverstayLabel(overstay), sessionEndedAt: new Date(new Date(appt.scheduledStart).getTime() + DAYCARE_FREE_SESSION_MS), already, available: !!service };
    }),

  addDaycareOverstay: operationalProcedure
    .input(z.object({ tenantId: z.number().int().positive().default(1), appointmentId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Database unavailable" });
      await requireApprovedStaffAppointmentAccess(db, ctx, input.appointmentId);
      const tenantId = tenantOf(ctx, input);
      const [appt] = await db.select({ scheduledStart: appointments.scheduledStart })
        .from(appointments).where(and(eq(appointments.id, input.appointmentId), eq(appointments.tenantId, tenantId))).limit(1);
      if (!appt) throw new TRPCError({ code: "NOT_FOUND", message: "Booking not found" });
      const overstay = daycareOverstay({ scheduledStart: appt.scheduledStart, pickedUpAt: Date.now(), dogs: 1 });
      if (!overstay) throw new TRPCError({ code: "BAD_REQUEST", message: "This dog is still inside the 4-hour session, so there is no daycare to add." });
      const service = await daycareService(db, tenantId);
      if (!service) throw new TRPCError({ code: "NOT_FOUND", message: "Add a Daycare extra to the price list first." });
      const [existing] = await db.select({ id: appointmentAddOns.id }).from(appointmentAddOns).where(and(
        eq(appointmentAddOns.appointmentId, input.appointmentId), eq(appointmentAddOns.pricingServiceId, service.id),
      )).limit(1);
      if (existing) throw new TRPCError({ code: "CONFLICT", message: "Daycare is already on this booking." });
      const overstayName = `${service.name}: ${overstay.hours} hour${overstay.hours === 1 ? "" : "s"} after the 4-hour session`.slice(0, 255);
      const memberDiscount = await memberDiscountForNewLine(db, tenantId, input.appointmentId, { name: overstayName, unitPrice: overstay.amount });
      await db.insert(appointmentAddOns).values({
        tenantId, appointmentId: input.appointmentId, pricingServiceId: service.id,
        name: overstayName,
        unitPrice: overstay.amount, quantity: 1, createdByUserId: ctx.user?.id ?? null,
        ...memberDiscount,
      });
      return { success: true, ...overstay };
    }),

  /**
   * Put a retail product on the booking's cart.
   *
   * Andy, 09/11/2026: "Add retail items into the appointment card so
   * these can be added to the cart for checkout."
   *
   * Separate from `add` rather than a flag on it, because the two take
   * different catalogues, have different failure modes and only one of
   * them moves stock. A single procedure branching on which id arrived
   * would be one function doing two jobs with one set of guards.
   */
  addRetail: operationalProcedure
    .input(z.object({
      tenantId: z.number().int().positive().default(1),
      appointmentId: z.number(),
      retailProductId: z.number(),
      quantity: z.number().int().min(1).max(20).default(1),
      /** Overrides the shelf price. Staff discretion at the counter. */
      unitPrice: z.number().min(0).max(10000).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Database unavailable" });
      const tenantId = tenantOf(ctx, input);
      await requireApprovedStaffAppointmentAccess(db, ctx, input.appointmentId);

      const [product] = await db.select().from(retailProducts).where(and(
        eq(retailProducts.id, input.retailProductId),
        eq(retailProducts.tenantId, tenantId),
      )).limit(1);
      if (!product) throw new TRPCError({ code: "NOT_FOUND", message: "That product is not in the catalogue" });
      /* Archived means withdrawn from sale. Reading the row and then
         refusing is deliberate: "not in the catalogue" for something
         staff can see in the Retail list would send them looking for a
         bug. */
      if (!product.isActive) {
        throw new TRPCError({ code: "BAD_REQUEST", message: `${product.name} is archived and not for sale` });
      }

      const unitPrice = input.unitPrice !== undefined
        ? input.unitPrice.toFixed(2)
        : (product.priceAud ?? "0.00");

      /*
       * The line and the stock move together or not at all. Without the
       * transaction a failed stock write leaves a sale on the bill that
       * never came off the shelf, which is the one of the two that
       * costs money.
       */
      const sale = stockAfterSale(Number(product.stockQty ?? 0), input.quantity);
      // Members: 10% off retail (shared/memberLineDiscount).
      const memberDiscount = await memberDiscountForNewLine(db, tenantId, input.appointmentId, { retailProductId: product.id, name: product.name, unitPrice });
      await db.transaction(async (tx: any) => {
        await tx.insert(appointmentAddOns).values({
          tenantId,
          appointmentId: input.appointmentId,
          retailProductId: product.id,
          // Snapshots, so a rename or a price rise never changes a past
          // bill — the same reason the service add-on copies them.
          name: product.name,
          unitPrice,
          quantity: input.quantity,
          createdByUserId: ctx.user?.id ?? null,
          ...memberDiscount,
        });
        await tx.update(retailProducts)
          .set({ stockQty: sale.remaining })
          .where(and(eq(retailProducts.id, product.id), eq(retailProducts.tenantId, tenantId)));
      });

      return {
        success: true,
        name: product.name,
        unitPrice,
        remaining: sale.remaining,
        warning: describeStockWarning(sale.warning, product.name),
      };
    }),

  /** Change what was charged, or how many. */
  update: operationalProcedure
    .input(z.object({
      tenantId: z.number().int().positive().default(1),
      id: z.number(),
      quantity: z.number().int().min(1).max(20).optional(),
      unitPrice: z.number().min(0).max(10000).optional(),
      /**
       * Who actually did it. Null clears it back to "whoever has the dog".
       * Andy, 27/10/2026: a teeth clean or a daycare on a two-dog booking
       * is often not done by that dog's own groomer.
       */
      staffId: z.number().int().positive().nullable().optional(),
      /** A discount on this line: percent OR amount, never both. */
      discountKind: z.enum(["percent", "amount"]).nullable().optional(),
      discountValue: z.union([z.number(), z.string()]).nullable().optional(),
      discountReason: z.string().max(MAX_DISCOUNT_REASON).nullable().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Database unavailable" });

      const [row] = await db.select().from(appointmentAddOns).where(and(
        eq(appointmentAddOns.id, input.id),
        eq(appointmentAddOns.tenantId, tenantOf(ctx, input)),
      )).limit(1);
      if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "That add-on is no longer on this appointment" });
      await requireApprovedStaffAppointmentAccess(db, ctx, row.appointmentId);

      const quantity = input.quantity ?? row.quantity;
      const unitPrice = input.unitPrice !== undefined ? input.unitPrice.toFixed(2) : row.unitPrice;

      // Only touch the discount when the caller mentions it, so editing a
      // quantity cannot silently wipe a discount somebody agreed.
      const discountTouched = input.discountKind !== undefined || input.discountValue !== undefined;
      let discountFields: Record<string, unknown> = {};
      if (discountTouched) {
        // Validated against the line's own gross, so "$50 off" on a $35
        // add-on is refused here rather than silently clamped later.
        const gross = (Number(unitPrice) * Math.max(1, quantity)).toFixed(2);
        const check = validateLineDiscount({
          kind: input.discountKind ?? null,
          value: input.discountValue ?? null,
          reason: input.discountReason ?? null,
          gross,
        });
        if (!check.ok) throw new TRPCError({ code: "BAD_REQUEST", message: check.error });
        discountFields = {
          discountPercent: check.discount?.kind === "percent" ? String(check.discount.value) : null,
          discountAmount: check.discount?.kind === "amount" ? check.discount.value.toFixed(2) : null,
          discountReason: check.reason,
        };
      }

      await db.update(appointmentAddOns).set({
        quantity,
        unitPrice,
        ...(input.staffId !== undefined ? { staffId: input.staffId } : {}),
        ...discountFields,
      }).where(eq(appointmentAddOns.id, input.id));

      return { success: true };
    }),

  /**
   * Tick an extra off once it has been done.
   *
   * Lauren, 27/10/2026: "We need them to be able to put a tick next to
   * it so we know it's checked off & completed." The board already
   * showed which extras a dog needed; nothing said whether one had
   * happened, so checking meant walking out the back to ask.
   *
   * operationalProcedure, and that is the whole point: the bather who
   * did the teeth clean is a restricted staff account, and they are
   * exactly who should be ticking it. protectedProcedure would reject
   * them and leave the job to whoever has an office login.
   *
   * Toggles rather than only setting, because the commonest correction
   * is a tick on the wrong line.
   */
  setDone: operationalProcedure
    .input(z.object({
      tenantId: z.number().int().positive().default(1),
      id: z.number(),
      done: z.boolean(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Database unavailable" });

      const [row] = await db.select().from(appointmentAddOns).where(and(
        eq(appointmentAddOns.id, input.id),
        eq(appointmentAddOns.tenantId, tenantOf(ctx, input)),
      )).limit(1);
      if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "That add-on is no longer on this appointment" });
      await requireApprovedStaffAppointmentAccess(db, ctx, row.appointmentId);

      // Who ticked it comes from the signed-in user's staff record, not
      // from the client: the point of recording it is that it cannot be
      // claimed on somebody else's behalf.
      const [me] = await db.select({ id: staff.id }).from(staff)
        .where(and(eq(staff.tenantId, tenantOf(ctx, input)), eq(staff.userId, ctx.user.id))).limit(1);

      await db.update(appointmentAddOns).set({
        completedAt: input.done ? new Date() : null,
        completedByStaffId: input.done ? (me?.id ?? null) : null,
      }).where(eq(appointmentAddOns.id, input.id));

      return { success: true, done: input.done };
    }),

  remove: operationalProcedure
    .input(z.object({ tenantId: z.number().int().positive().default(1), id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Database unavailable" });

      const [row] = await db.select().from(appointmentAddOns).where(and(
        eq(appointmentAddOns.id, input.id),
        eq(appointmentAddOns.tenantId, tenantOf(ctx, input)),
      )).limit(1);
      if (!row) return { success: true };
      await requireApprovedStaffAppointmentAccess(db, ctx, row.appointmentId);

      /*
       * A retail line goes back on the shelf when it comes off the bill.
       *
       * Stock falls when the line is ADDED, so every add needs exactly
       * one matching restore or the count drifts down for ever — the
       * client changes their mind, the line comes off, and nothing
       * notices the shampoo is still there.
       *
       * Both writes in one transaction for the same reason as the sale:
       * a delete that succeeds while the restock fails loses the item.
       */
      if (isRetailLine(row)) {
        await db.transaction(async (tx: any) => {
          await tx.delete(appointmentAddOns).where(eq(appointmentAddOns.id, input.id));
          await tx.update(retailProducts)
            .set({ stockQty: sql`${retailProducts.stockQty} + ${row.quantity}` })
            .where(and(
              eq(retailProducts.id, row.retailProductId as number),
              eq(retailProducts.tenantId, tenantOf(ctx, input)),
            ));
        });
        return { success: true, restocked: row.quantity };
      }

      await db.delete(appointmentAddOns).where(eq(appointmentAddOns.id, input.id));
      return { success: true };
    }),
});

/**
 * The add-ons on an appointment, shaped for an invoice.
 *
 * Exported for the two places that raise one — automatically on
 * completion, and from "Create Bills" — so the itemised lines cannot
 * drift apart between them.
 */
export async function loadAddOnsForInvoice(db: any, tenantId: number, appointmentId: number) {
  const rows = await db.select({
    name: appointmentAddOns.name,
    unitPrice: appointmentAddOns.unitPrice,
    quantity: appointmentAddOns.quantity,
    // The discount columns belong HERE, not only on the editor's list.
    // Without them buildInvoiceLines sees no discount and bills the full
    // rate — the money is recorded and never taken off, which is the
    // same shape as the monthly-billing miss on 23/10/2026.
    discountPercent: appointmentAddOns.discountPercent,
    discountAmount: appointmentAddOns.discountAmount,
    discountReason: appointmentAddOns.discountReason,
  }).from(appointmentAddOns).where(and(
    eq(appointmentAddOns.tenantId, tenantId),
    eq(appointmentAddOns.appointmentId, appointmentId),
  )).orderBy(asc(appointmentAddOns.id));
  return rows as {
    name: string; unitPrice: string; quantity: number;
    discountPercent: string | null; discountAmount: string | null; discountReason: string | null;
  }[];
}

/**
 * This dog's later, still-scheduled bookings in the same repeat series.
 * Empty when the booking is not part of a series.
 */
async function laterSeriesBookings(db: any, tenantId: number, appointmentId: number) {
  const [source] = await db.select({
    id: appointments.id,
    petId: appointments.petId,
    scheduledStart: appointments.scheduledStart,
    recurringGroupId: appointments.recurringGroupId,
  }).from(appointments).where(and(eq(appointments.id, appointmentId), eq(appointments.tenantId, tenantId))).limit(1);
  if (!source?.recurringGroupId) return [];

  const series = await db.select({
    id: appointments.id,
    petId: appointments.petId,
    workflowState: appointments.workflowState,
    scheduledStart: appointments.scheduledStart,
  }).from(appointments).where(and(
    eq(appointments.tenantId, tenantId),
    eq(appointments.recurringGroupId, source.recurringGroupId),
    eq(appointments.petId, source.petId),
    gt(appointments.scheduledStart, source.scheduledStart),
  ));
  return seriesBookingsNeedingExtra({
    source: { id: source.id, petId: source.petId, scheduledStart: new Date(source.scheduledStart) },
    series: series.map((b: any) => ({ ...b, scheduledStart: new Date(b.scheduledStart) })),
    alreadyHaveIt: new Set(),
  });
}

/**
 * How many later bookings "Add to later bookings" would reach. Zero for
 * restricted staff, who cannot use it, and zero on any failure: this
 * rides on `list`, which the floor depends on, and a count for a button
 * must never be the reason a dog's extras fail to load.
 */
async function countLaterInSeries(db: any, user: { role: string } | null | undefined, tenantId: number, appointmentId: number) {
  if (!user || user.role === "staff") return 0;
  try {
    return (await laterSeriesBookings(db, tenantId, appointmentId)).length;
  } catch (error) {
    console.error("[add-ons] later-in-series count failed:", error);
    return 0;
  }
}

/**
 * The extras each source booking hands on to its repeats, keyed by the
 * source appointment id. Loaded once, before a series is written.
 */
export async function loadExtrasForRepeats(db: any, tenantId: number, sourceAppointmentIds: number[]) {
  const byAppointment = new Map<number, CarriedExtra[]>();
  if (sourceAppointmentIds.length === 0) return byAppointment;
  const rows = await db.select().from(appointmentAddOns).where(and(
    eq(appointmentAddOns.tenantId, tenantId),
    inArray(appointmentAddOns.appointmentId, sourceAppointmentIds),
  )).orderBy(asc(appointmentAddOns.id));
  for (const id of sourceAppointmentIds) {
    byAppointment.set(id, extrasCarriedToRepeat(rows.filter((r: { appointmentId: number }) => r.appointmentId === id)));
  }
  return byAppointment;
}

/** Write a source booking's carried extras onto one new repeat of it. */
export async function copyExtrasToRepeat(
  db: any,
  input: { tenantId: number; appointmentId: number; extras: readonly CarriedExtra[]; userId: number | null },
) {
  if (input.extras.length === 0) return;
  /* Thrown, not skipped: the caller runs this in the same transaction as
     the booking, so a repeat is never left behind without its extras. */
  if (!input.appointmentId) throw new Error("Could not copy the booking's extras onto its repeat");
  await db.insert(appointmentAddOns).values(input.extras.map((extra) => ({
    ...extra,
    tenantId: input.tenantId,
    appointmentId: input.appointmentId,
    createdByUserId: input.userId,
  })));
}
