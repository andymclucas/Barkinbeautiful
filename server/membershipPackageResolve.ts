/**
 * Turn a package id chosen on screen into the plan a membership is put on,
 * checked against the dog's recorded weight.
 *
 * Shared by adding a membership (`memberships.create`) and moving one to
 * another plan (`membershipPlanChanges.change`), so the two cannot come to
 * disagree about which plans a dog may have or what they cost.
 */
import { and, eq } from "drizzle-orm";
import { membershipPlans } from "../drizzle/schema";
import type { getDb } from "./db";
import { getMembershipPackageById, getMembershipWeightBand, type MembershipWeightClass } from "../shared/membershipPackages";
import { customPlanId, fromPlan, validatePlanForAssignment, type STORABLE_SERVICE_TYPES, type STORABLE_TIERS } from "../shared/membershipAssignable";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export type ResolvedMembershipPackage = {
  name: string;
  tier: typeof STORABLE_TIERS[number];
  serviceType: typeof STORABLE_SERVICE_TYPES[number];
  weightClass: string | null;
  weeklyPrice: number;
  appointmentIntervalWeeks: number;
};

export async function resolveMembershipPackage(
  db: Db,
  tenantId: number,
  pet: { weightKg: string | number | null | undefined; weight: string | number | null | undefined },
  packageId: string,
  manualWeightClass?: MembershipWeightClass,
): Promise<ResolvedMembershipPackage> {
  // Either a built-in package or one the salon wrote. A custom plan
  // is identified by a "plan:<id>" package id.
  const planRowId = customPlanId(packageId);
  let membershipPackage: { name: string; tier: string; serviceType: string; weightClass: string | null; weeklyPrice: number; appointmentIntervalWeeks: number } | null = null;

  if (planRowId !== null) {
    const [plan] = await db.select().from(membershipPlans).where(and(
      eq(membershipPlans.id, planRowId),
      eq(membershipPlans.tenantId, tenantId),
      eq(membershipPlans.isActive, true),
    )).limit(1);
    if (plan) membershipPackage = fromPlan(plan);
  } else {
    const builtIn = getMembershipPackageById(packageId);
    if (builtIn) membershipPackage = { ...builtIn, weightClass: builtIn.weightClass };
  }

  const recordedWeightBand = getMembershipWeightBand(pet.weightKg ?? pet.weight);
  if (recordedWeightBand && manualWeightClass && manualWeightClass !== recordedWeightBand.id) {
    throw new Error("The selected weight band does not match this dog's recorded weight");
  }
  const selectedWeightClass = recordedWeightBand?.id ?? manualWeightClass;
  if (!membershipPackage) {
    throw new Error("That membership is no longer available");
  }
  // A bespoke plan with no weight band suits any dog — that is the
  // point of writing one. Only a plan that NAMES a band has to match.
  if (membershipPackage.weightClass !== null && (!selectedWeightClass || membershipPackage.weightClass !== selectedWeightClass)) {
    throw new Error(recordedWeightBand ? "Choose a valid membership package for this dog's recorded weight" : "Choose a membership tier and approved weight band for this dog");
  }
  // memberships.tier is a database enum, so a custom plan has to name
  // one of the five. The plan's NAME carries the branding — "Silver +"
  // stores as tier "silver", name "Silver +" — and the error says so
  // rather than failing with a column constraint nobody can read.
  const tierCheck = validatePlanForAssignment(membershipPackage);
  if (!tierCheck.ok) throw new Error(tierCheck.reason);

  return membershipPackage as ResolvedMembershipPackage;
}
