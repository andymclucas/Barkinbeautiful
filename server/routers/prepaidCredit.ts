/**
 * Where a prepaid client's credit stands (Andy, 04/12/2026).
 *
 * Read by the banner on the client's page and the short line on an open
 * booking. A prepaid membership is paid up front into store credit and
 * each covered groom draws one groom's worth from it (server/prepaidCredit.ts);
 * this says how much is left and whether it is under one groom cycle, so
 * Lauren knows to ring them.
 *
 * protectedProcedure — owners and admins, not restricted staff — because
 * it is a client's balance, and storeCredit.getBalance, the existing view
 * of the same money, is protectedProcedure too. Not widened.
 */
import { z } from "zod";
import { router, protectedProcedure, tenantOf } from "../_core/trpc";
import { getDb } from "../db";
import { loadPrepaidCreditPosition, loadPrepaidGroomStatus } from "../prepaidCredit";
import { prepaidCreditBanner, prepaidCreditShortLabel, prepaidGroomLine } from "../../shared/prepaidMembership";

export const prepaidCreditRouter = router({
  status: protectedProcedure
    .input(z.object({ tenantId: z.number().default(1), clientId: z.number() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return null;
      const position = await loadPrepaidCreditPosition(db, tenantOf(ctx, input), input.clientId);
      if (!position) return null;
      return {
        ...position,
        banner: prepaidCreditBanner(position),
        short: prepaidCreditShortLabel(position),
      };
    }),

  /**
   * The line under a prepaid booking's $0 price (ticket 0164). Same access
   * as status: it carries the client's balance.
   */
  groomForAppointment: protectedProcedure
    .input(z.object({ tenantId: z.number().default(1), appointmentId: z.number().int().positive() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return null;
      const status = await loadPrepaidGroomStatus(db, tenantOf(ctx, input), input.appointmentId);
      if (!status) return null;
      return { ...status, line: prepaidGroomLine(status) };
    }),
});
