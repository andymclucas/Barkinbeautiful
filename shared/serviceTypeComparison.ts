/**
 * Each service's figures beside the same service in the previous period.
 *
 * Andy, 04/12/2026, on Reporting > Financial: "Add in a vs previous month
 * for all services so admin can see if there has been a dramatic change in
 * particular services."
 *
 * A service the earlier period had and this one has not is kept, at $0,
 * because a service disappearing is exactly the dramatic change asked
 * about. Order is the current period's (largest revenue first); services
 * only in the earlier period follow, largest first.
 */
export type ServiceTypeFigures = { serviceType: string; count: number; revenue: number };

export type ServiceTypeComparison = ServiceTypeFigures & {
  /** Undefined while the earlier period is still being fetched. */
  previousCount: number | undefined;
  previousRevenue: number | undefined;
};

export function compareServiceTypes(
  current: readonly ServiceTypeFigures[],
  previous: readonly ServiceTypeFigures[] | undefined,
): ServiceTypeComparison[] {
  const before = new Map((previous ?? []).map((p) => [p.serviceType, p]));
  const rows: ServiceTypeComparison[] = current.map((c) => ({
    ...c,
    previousCount: previous ? before.get(c.serviceType)?.count ?? 0 : undefined,
    previousRevenue: previous ? before.get(c.serviceType)?.revenue ?? 0 : undefined,
  }));
  if (previous) {
    const seen = new Set(current.map((c) => c.serviceType));
    const gone = previous.filter((p) => !seen.has(p.serviceType)).sort((a, b) => b.revenue - a.revenue);
    for (const p of gone) rows.push({ serviceType: p.serviceType, count: 0, revenue: 0, previousCount: p.count, previousRevenue: p.revenue });
  }
  return rows;
}
