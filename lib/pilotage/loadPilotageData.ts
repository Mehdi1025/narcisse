import { createAdminClient } from "@/lib/supabase/admin";
import { parisParts } from "@/lib/time/paris";
import {
  computePilotage,
  type FinanceEntryRow,
  type PilotageComputeInput,
  type PilotageSettings,
  type PilotageSnapshot,
  type ReservationPilotageRow,
} from "./computePilotage";
import { parisMonthBoundsUtc, prevMonthsYm } from "./parisMonth";

function addDaysYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

export async function loadPilotageSnapshot(
  month: string,
  settings: PilotageSettings,
): Promise<{
  snapshot: PilotageSnapshot;
  obligations: { id: string; label: string; due_date: string; category: string }[];
}> {
  const db = createAdminClient();
  const { startUtc, endExclusiveUtc } = parisMonthBoundsUtc(month);
  const treasuryEnd = addDaysYmd(settings.treasury_balance_date, 90);
  const historyMonths = prevMonthsYm(month, 3);
  const historyStart = historyMonths.length
    ? parisMonthBoundsUtc(historyMonths[historyMonths.length - 1]).startUtc
    : startUtc;

  const rangeStart = new Date(
    Math.min(historyStart.getTime(), parisMonthBoundsUtc(settings.treasury_balance_date.slice(0, 7)).startUtc.getTime()),
  );
  const rangeEnd = new Date(Math.max(endExclusiveUtc.getTime(), new Date(treasuryEnd + "T23:59:59Z").getTime()));

  const [
    chargesRes,
    financeRes,
    reservationsRes,
    encaisseRes,
    shopOrdersRes,
    ratesRes,
    workersRes,
    expensesRes,
    obligationsRes,
    servicesRes,
    productsRes,
  ] = await Promise.all([
    db.from("recurring_charges").select("amount_cents, frequency, due_day, start_date, end_date, active"),
    db
      .from("finance_entries_all")
      .select("id, amount_cents, recorded_at, channel, ref_id, ref_type")
      .gte("recorded_at", rangeStart.toISOString())
      .lt("recorded_at", rangeEnd.toISOString()),
    db
      .from("reservations")
      .select("id, status, service_id, worker_id, start_at")
      .gte("start_at", rangeStart.toISOString())
      .lt("start_at", rangeEnd.toISOString()),
    db.from("finance_entries").select("reservation_id, amount_cents").not("reservation_id", "is", null),
    db
      .from("shop_orders")
      .select("id, paid_at")
      .in("payment_status", ["paid", "refunded"])
      .not("paid_at", "is", null)
      .gte("paid_at", rangeStart.toISOString())
      .lt("paid_at", rangeEnd.toISOString()),
    db.from("worker_service_rates").select("worker_id, service_id, rate"),
    db.from("workers").select("id, commission_rate"),
    db
      .from("expenses")
      .select("spent_on, amount_cents")
      .gte("spent_on", settings.treasury_balance_date)
      .lte("spent_on", treasuryEnd),
    db
      .from("obligations")
      .select("id, label, due_date, category")
      .is("done_at", null)
      .order("due_date", { ascending: true })
      .limit(8),
    db.from("services").select("id, name, duration_minutes, price_cents, consumables_cost_cents"),
    db.from("products").select("id, cost_cents"),
  ]);

  const serviceMap = new Map(
    (servicesRes.data ?? []).map((s) => [
      s.id,
      {
        name: s.name,
        duration_minutes: s.duration_minutes,
        price_cents: s.price_cents,
        consumables_cost_cents: s.consumables_cost_cents ?? 0,
      },
    ]),
  );
  const productCost = new Map((productsRes.data ?? []).map((p) => [p.id, p.cost_cents ?? 0]));

  const orderIds = (shopOrdersRes.data ?? []).map((o) => o.id);
  let shopLines: { order_id: string; quantity: number; product_id: string | null }[] = [];
  if (orderIds.length > 0) {
    const { data: lines } = await db.from("shop_order_lines").select("order_id, quantity, product_id").in("order_id", orderIds);
    shopLines = lines ?? [];
  }

  const paidAtByOrder = new Map((shopOrdersRes.data ?? []).map((o) => [o.id, o.paid_at as string]));

  const reservationEncaissement = new Map<string, number>();
  for (const row of encaisseRes.data ?? []) {
    if (!row.reservation_id) continue;
    reservationEncaissement.set(
      row.reservation_id,
      (reservationEncaissement.get(row.reservation_id) ?? 0) + row.amount_cents,
    );
  }

  const reservations: ReservationPilotageRow[] = (reservationsRes.data ?? []).map((r) => {
    const svc = serviceMap.get(r.service_id);
    return {
      id: r.id,
      status: r.status,
      service_id: r.service_id,
      service_name: svc?.name ?? "Prestation",
      worker_id: r.worker_id,
      duration_minutes: svc?.duration_minutes ?? 0,
      price_cents: svc?.price_cents ?? 0,
      consumables_cost_cents: svc?.consumables_cost_cents ?? 0,
      start_at: r.start_at,
    };
  });

  const shopCogsLines: { quantity: number; cost_cents: number; paid_at: string }[] = [];
  for (const l of shopLines) {
    const paid_at = paidAtByOrder.get(l.order_id);
    if (!paid_at) continue;
    shopCogsLines.push({
      quantity: l.quantity,
      cost_cents: l.product_id ? (productCost.get(l.product_id) ?? 0) : 0,
      paid_at,
    });
  }

  const monthShopCogs = shopCogsLines.filter((l) => parisParts(new Date(l.paid_at)).ymd.startsWith(month));

  const workerRates = new Map<string, number | null>();
  for (const w of workersRes.data ?? []) {
    workerRates.set(w.id, w.commission_rate);
  }

  const input: PilotageComputeInput = {
    month,
    recurringCharges: (chargesRes.data ?? []).map((c) => ({
      amount_cents: c.amount_cents,
      frequency: c.frequency as "mensuelle" | "trimestrielle" | "annuelle",
      start_date: c.start_date,
      end_date: c.end_date,
      active: c.active,
    })),
    recurringChargesOutflow: (chargesRes.data ?? []).map((c) => ({
      amount_cents: c.amount_cents,
      frequency: c.frequency as "mensuelle" | "trimestrielle" | "annuelle",
      due_day: c.due_day,
      start_date: c.start_date,
      end_date: c.end_date,
      active: c.active,
    })),
    financeEntries: (financeRes.data ?? []) as FinanceEntryRow[],
    reservations,
    reservationEncaissement,
    shopCogsLines: monthShopCogs.map((l) => ({ quantity: l.quantity, cost_cents: l.cost_cents })),
    serviceRates: ratesRes.data ?? [],
    workerRates,
    expenses: (expensesRes.data ?? []).map((e) => ({ spent_on: e.spent_on, amount_cents: e.amount_cents })),
    settings,
  };

  const snapshot = computePilotage(input);
  return { snapshot, obligations: obligationsRes.data ?? [] };
}