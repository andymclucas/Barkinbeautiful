/**
 * Reprice every future non-member booking from Pricing & Services.
 *
 * Andy, 04/12/2026: "Pull all pricing from the pricing and services section
 * for all appts", with two choices made the same afternoon:
 *   - a non-member's rate is set by how often the dog comes
 *     (shared/cadencePriceTier.ts: <=6 weeks VIP, 7-8 Regular, else New);
 *   - "All future non-member" bookings, including ones already priced.
 *
 *   corepack pnpm exec tsx --env-file=<.env> scripts/reprice-future-from-catalogue-2026-12-04.ts --out plan.csv [--apply --backup backup.json]
 *
 * Changes only bookings that are: in the future, still "scheduled" (not on
 * the floor), not cancelled, not on a membership, for a dog NOT on a live
 * membership (those should be covered, not priced), not day care, not paid
 * or part-paid, not invoiced, not discounted or hand-overridden, and not set
 * to pay from store credit (prepaid). Anything else is reported, untouched.
 */
import { readFileSync, writeFileSync } from "node:fs";
import mysql from "mysql2/promise";
import { cadenceKind, cadenceWeeks, cataloguePriceFor, cataloguePricesFor, tierFromCadence } from "../shared/cadencePriceTier";
import { bandForWeight } from "../shared/dogSizeBand";

const args = process.argv.slice(2);
const argOf = (n: string) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const APPLY = args.includes("--apply");
const out = argOf("--out") ?? "reprice-plan.csv";
const backup = argOf("--backup");
if (APPLY && !backup) throw new Error("--apply needs --backup");
void readFileSync;

async function main() {
  const c = await mysql.createConnection({ uri: process.env.DATABASE_URL!, ssl: { minVersion: "TLSv1.2", rejectUnauthorized: true }, timezone: "Z" });
  const [cat] = await c.query("SELECT id, name, legacy_service_type AS legacyServiceType, weight_band AS weightBand, price_mode AS priceMode, price_aud AS priceAud, sort_order AS sortOrder FROM pricing_services WHERE tenant_id=1 AND catalogue_type='service' AND is_active=1") as any;
  const [appts] = await c.query(`
    SELECT a.id, a.pet_id, a.client_id, a.service_type, a.price, a.scheduled_start, a.membership_id,
           a.discount_amount, a.discount_percent, a.billed_total_override, a.pay_with_store_credit,
           p.weight_kg, p.size_band
      FROM appointments a JOIN pets p ON p.id = a.pet_id
     WHERE a.tenant_id = 1 AND a.scheduled_start > NOW() AND a.status <> 'cancelled' AND a.workflow_state = 'scheduled'`) as any;
  const ids = appts.map((a: any) => a.id).concat([0]);
  const petIds = Array.from(new Set(appts.map((a: any) => a.pet_id))).concat([0]);
  const [paid] = await c.query("SELECT DISTINCT appointment_id id FROM appointment_payments WHERE appointment_id IN (?)", [ids]) as any;
  const [inv] = await c.query("SELECT DISTINCT appointment_id id FROM invoices WHERE appointment_id IN (?) AND status <> 'cancelled'", [ids]) as any;
  const [plan] = await c.query(`SELECT pet_id pid FROM memberships WHERE tenant_id=1 AND is_test=0 AND status IN ('active','paused','pending_payment') AND pet_id IS NOT NULL
      UNION SELECT mp.pet_id FROM membership_pets mp JOIN memberships m ON m.id=mp.membership_id WHERE m.tenant_id=1 AND m.is_test=0 AND m.status IN ('active','paused','pending_payment')`) as any;
  const [visits] = await c.query("SELECT pet_id, scheduled_start, service_type FROM appointments WHERE tenant_id=1 AND pet_id IN (?) AND status <> 'cancelled' AND workflow_state NOT IN ('cancelled','no_show') AND service_type <> 'daycare'", [petIds]) as any;
  const paidSet = new Set(paid.map((r: any) => r.id)), invSet = new Set(inv.map((r: any) => r.id)), onPlan = new Set(plan.map((r: any) => r.pid));
  const visitsByPet = new Map<string, Date[]>();
  for (const v of visits) { const k = `${v.pet_id}|${cadenceKind(v.service_type)}`; const l = visitsByPet.get(k) ?? []; l.push(v.scheduled_start); visitsByPet.set(k, l); }

  type Line = { id: number; date: string; service: string; current: string; tier: string; weeks: string; newPrice: string; action: string; note: string };
  const lines: Line[] = [];
  for (const a of appts) {
    const base = { id: a.id, date: new Date(a.scheduled_start).toISOString().slice(0, 10), service: a.service_type, current: a.price ?? "", tier: "", weeks: "", newPrice: "" };
    const skip = (note: string) => lines.push({ ...base, action: "skip", note });
    if (a.membership_id) { skip("member booking"); continue; }
    if (onPlan.has(a.pet_id)) { skip("dog on a membership, booking not linked"); continue; }
    if (a.service_type === "daycare") { skip("day care"); continue; }
    if (paidSet.has(a.id)) { skip("payment recorded"); continue; }
    if (invSet.has(a.id)) { skip("invoiced"); continue; }
    if (Number(a.discount_amount ?? 0) > 0 || Number(a.discount_percent ?? 0) > 0) { skip("discounted"); continue; }
    if (a.billed_total_override !== null) { skip("billed total overridden"); continue; }
    if (a.pay_with_store_credit) { skip("paid from store credit (prepaid)"); continue; }
    const weeks = cadenceWeeks(a.scheduled_start, (visitsByPet.get(`${a.pet_id}|${cadenceKind(a.service_type)}`) ?? []).filter((d) => new Date(d).getTime() !== new Date(a.scheduled_start).getTime()));
    const tier = tierFromCadence(weeks);
    const band = bandForWeight(a.weight_kg) ?? a.size_band ?? null;
    const price = cataloguePriceFor({ serviceType: a.service_type, sizeBand: band, tier, catalogue: cat });
    const withTier = { ...base, tier, weeks: weeks === null ? "" : String(weeks) };
    if (!price.ok) { lines.push({ ...withTier, action: "hold", note: price.reason }); continue; }
    const cur = a.price === null ? null : Number(a.price);
    // Already on a valid figure for this size and rate (e.g. the $88 short-hair tidy): leave it.
    const valid = cataloguePricesFor({ serviceType: a.service_type, sizeBand: band, tier, catalogue: cat });
    if (cur !== null && valid.includes(cur)) { lines.push({ ...withTier, newPrice: cur.toFixed(2), action: "same", note: "already a price-list figure" }); continue; }
    lines.push({ ...withTier, newPrice: price.priceAud, action: cur === null || cur === 0 ? "fill" : "change", note: price.optionName });
  }
  const esc = (v: unknown) => { const t = String(v ?? ""); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  const cols: (keyof Line)[] = ["id", "date", "service", "current", "tier", "weeks", "newPrice", "action", "note"];
  writeFileSync(out, [cols.join(","), ...lines.sort((x, y) => x.date.localeCompare(y.date)).map((l) => cols.map((k) => esc(l[k])).join(","))].join("\n") + "\n");
  const count: Record<string, number> = {};
  for (const l of lines) count[l.action] = (count[l.action] ?? 0) + 1;
  const todo = lines.filter((l) => l.action === "fill" || l.action === "change");
  const before = todo.reduce((s, l) => s + Number(l.current || 0), 0), after = todo.reduce((s, l) => s + Number(l.newPrice), 0);
  console.log(JSON.stringify({ total: lines.length, ...count, changeBefore: before.toFixed(2), changeAfter: after.toFixed(2), csv: out }));
  if (!APPLY) { await c.end(); return; }
  writeFileSync(backup!, JSON.stringify(todo.map((l) => ({ id: l.id, price: l.current === "" ? null : l.current })), null, 2));
  await c.beginTransaction();
  try {
    for (const l of todo) {
      const guard = l.current === "" ? "price IS NULL" : "price = ?";
      const params: unknown[] = [l.newPrice, l.newPrice, l.id];
      if (l.current !== "") params.push(l.current);
      const [res] = await c.query(`UPDATE appointments SET price=?, gross_price=? WHERE id=? AND tenant_id=1 AND membership_id IS NULL AND workflow_state='scheduled' AND ${guard}`, params) as any;
      if (res.affectedRows !== 1) throw new Error(`appointment ${l.id} changed under us; nothing written`);
    }
    await c.commit();
    console.log(`written ${todo.length}; backup ${backup}`);
  } catch (e) { await c.rollback(); throw e; } finally { await c.end(); }
}
main().catch((e) => { console.error(e); process.exit(1); });
