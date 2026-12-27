import { computeBreakEven, type BreakEvenResult } from "./breakEven";
import { estimateCommissionCents, resolveCommissionRate } from "./commissionEstimate";
import { monthlyEquivalentFixed, type RecurringChargeInput } from "./monthlyFixedCharges";
import { isInstantInParisMonth, prevMonthsYm } from "./parisMonth";
import { recurringChargeOutflows, type RecurringChargeOutflowInput } from "./recurringOutflows";
import { aggregateServiceProfitability, type ServiceProfitLineInput, type ServiceProfitRow } from "./serviceProfitability";
import { computeTreasury90, type Treasury90Result } from "./treasury90";
import {
  commissionsByMonthFromLines,
  sumSalonVariableCosts,
  sumShopCogs,
  type SalonVariableLine,
  type ShopCogsLine,
} from "./variableCosts";
import { parisParts } from "@/lib/time/paris";

export type FinanceEntryRow = {
  id: string;
  amount_cents: number;
  recorded_at: string;
  channel: string;
  ref_id: string | null;
  ref_type: string;
};

export type ReservationPilotageRow = {
  id: string;
  status: string;
  service_id: string;
  service_name: string;
  worker_id: string | null;
  duration_minutes: number;
  price_cents: number;
  consumables_cost_cents: number;
  start_at: string;
};

export type ExpenseOutflowRow = {
  spent_on: string;
  amount_cents: number;
};

export type PilotageSettings = {
  treasury_balance_cents: number;
  treasury_balance_date: string;
  treasury_alert_cents: number;
  commission_payment_day: number;
};

export type PilotageComputeInput = {
  month: string;
  recurringCharges: RecurringChargeInput[];
  recurringChargesOutflow: RecurringChargeOutflowInput[];
  financeEntries: FinanceEntryRow[];
  reservations: ReservationPilotageRow[];
  reservationEncaissement: Map<string, number>;
  shopCogsLines: ShopCogsLine[];
  serviceRates: { worker_id: string; service_id: string; rate: number }[];
  workerRates: Map<string, number | null>;
  expenses: ExpenseOutflowRow[];
  settings: PilotageSettings;
};

export type PilotageSnapshot = {
  month: string;
  fixedChargesMonthlyCents: number;
  revenueCents: number;
  variableCostsCents: number;
  variableBreakdown: { commissions: number; consumables: number; shopCogs: number };
  projectedRevenueCents: number;
  breakEven: BreakEvenResult;
  treasury: Treasury90Result & {
    balanceCents: number;
    alertCents: number;
    startDate: string;
  };
  serviceProfitability: ServiceProfitRow[];
};

function salonLinesForMonth(
  reservations: ReservationPilotageRow[],
  reservationEncaissement: Map<string, number>,
  ym: string,
): SalonVariableLine[] {
  return reservations
    .filter((r) => r.status === "terminee" && isInstantInParisMonth(r.start_at, ym))
    .map((r) => ({
      reservation_id: r.id,
      service_id: r.service_id,
      worker_id: r.worker_id,
      encaissement_cents: reservationEncaissement.get(r.id) ?? 0,
      consumables_cents: r.consumables_cost_cents,
    }));
}

function revenueInParisMonth(entries: FinanceEntryRow[], ym: string): number {
  return entries
    .filter((e) => isInstantInParisMonth(e.recorded_at, ym))
    .reduce((s, e) => s + e.amount_cents, 0);
}

function encaissementCountInMonth(entries: FinanceEntryRow[], ym: string): number {
  return entries.filter((e) => isInstantInParisMonth(e.recorded_at, ym) && e.amount_cents > 0).length;
}

function projectedConfirmeeCents(reservations: ReservationPilotageRow[], ym: string, todayYmd: string): number {
  let total = 0;
  for (const r of reservations) {
    if (r.status !== "confirmee" && r.status !== "en_cours") continue;
    if (!isInstantInParisMonth(r.start_at, ym)) continue;
    const rYmd = parisParts(new Date(r.start_at)).ymd;
    if (rYmd < todayYmd) continue;
    total += r.price_cents;
  }
  return total;
}

function revenueByDayParis(entries: FinanceEntryRow[], ym: string): { ymd: string; cents: number }[] {
  const map = new Map<string, number>();
  for (const e of entries) {
    if (!isInstantInParisMonth(e.recorded_at, ym)) continue;
    const ymd = parisParts(new Date(e.recorded_at)).ymd;
    map.set(ymd, (map.get(ymd) ?? 0) + e.amount_cents);
  }
  return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([ymd, cents]) => ({ ymd, cents }));
}

function serviceProfitLines(
  reservations: ReservationPilotageRow[],
  reservationEncaissement: Map<string, number>,
  ym: string,
  serviceRates: { worker_id: string; service_id: string; rate: number }[],
  workerRates: Map<string, number | null>,
): ServiceProfitLineInput[] {
  const lines: ServiceProfitLineInput[] = [];
  for (const r of reservations) {
    if (r.status !== "terminee" || !isInstantInParisMonth(r.start_at, ym)) continue;
    const revenue = reservationEncaissement.get(r.id) ?? 0;
    let commission = 0;
    if (r.worker_id && revenue > 0) {
      const rate = resolveCommissionRate(r.service_id, r.worker_id, serviceRates, workerRates);
      if (rate != null) commission = estimateCommissionCents(revenue, rate);
    }
    lines.push({
      service_id: r.service_id,
      service_name: r.service_name,
      reservation_id: r.id,
      duration_minutes: r.duration_minutes,
      revenue_cents: revenue,
      commission_cents: commission,
      consumables_cents: r.consumables_cost_cents,
    });
  }
  return lines;
}

function buildTreasuryEvents(input: PilotageComputeInput): {
  events: { ymd: string; amount_cents: number }[];
} {
  const start = input.settings.treasury_balance_date;
  const end = addDaysYmd(start, 89);

  const events: { ymd: string; amount_cents: number }[] = [];

  for (const e of input.financeEntries) {
    const ymd = parisParts(new Date(e.recorded_at)).ymd;
    if (ymd < start || ymd > end) continue;
    events.push({ ymd, amount_cents: e.amount_cents });
  }

  const encaisseIds = new Set<string>();
  for (const fe of input.financeEntries) {
    if (fe.ref_type === "reservation" && fe.ref_id) encaisseIds.add(fe.ref_id);
  }

  for (const r of input.reservations) {
    if (r.status !== "confirmee" && r.status !== "en_cours") continue;
    if (encaisseIds.has(r.id)) continue;
    const ymd = parisParts(new Date(r.start_at)).ymd;
    if (ymd < start || ymd > end) continue;
    events.push({ ymd, amount_cents: r.price_cents });
  }

  for (const ex of input.expenses) {
    if (ex.spent_on < start || ex.spent_on > end) continue;
    events.push({ ymd: ex.spent_on, amount_cents: -ex.amount_cents });
  }

  events.push(...recurringChargeOutflows(input.recurringChargesOutflow, start, end));

  return { events };
}

function addDaysYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

export function computePilotage(input: PilotageComputeInput, opts?: { todayYmd?: string }): PilotageSnapshot {
  const ym = input.month;
  const todayYmd = opts?.todayYmd ?? parisParts(new Date()).ymd;

  const fixedChargesMonthlyCents = monthlyEquivalentFixed(input.recurringCharges);
  const revenueCents = revenueInParisMonth(input.financeEntries, ym);
  const encaissementCount = encaissementCountInMonth(input.financeEntries, ym);

  const salonLines = salonLinesForMonth(input.reservations, input.reservationEncaissement, ym);
  const salonVar = sumSalonVariableCosts(salonLines, input.serviceRates, input.workerRates);
  const shopCogs = sumShopCogs(input.shopCogsLines);
  const variableCostsCents = salonVar.total + shopCogs;

  const prev3 = prevMonthsYm(ym, 3);
  let revenue3m = 0;
  let variable3m = 0;
  let count3m = 0;
  for (const m of prev3) {
    revenue3m += revenueInParisMonth(input.financeEntries, m);
    count3m += encaissementCountInMonth(input.financeEntries, m);
    const sl = salonLinesForMonth(input.reservations, input.reservationEncaissement, m);
    const sv = sumSalonVariableCosts(sl, input.serviceRates, input.workerRates);
    variable3m += sv.total;
    // shop cogs per month would need per-month lines — omitted in fallback (salon-heavy)
  }

  const projectedExtra = projectedConfirmeeCents(input.reservations, ym, todayYmd);
  const projectedRevenueCents = revenueCents + projectedExtra;

  const breakEven = computeBreakEven({
    fixedChargesCents: fixedChargesMonthlyCents,
    revenueCents,
    variableCostsCents,
    encaissementCount,
    revenue3mCents: revenue3m,
    variable3mCents: variable3m,
    encaissementCount3m: count3m,
    projectedRevenueCents,
    revenueByDay: revenueByDayParis(input.financeEntries, ym),
  });

  const reservationMonthYm = (rid: string) => {
    const r = input.reservations.find((x) => x.id === rid);
    return r ? parisParts(new Date(r.start_at)).ymd.slice(0, 7) : ym;
  };

  const allSalonLines = input.reservations
    .filter((r) => r.status === "terminee")
    .map((r) => ({
      reservation_id: r.id,
      service_id: r.service_id,
      worker_id: r.worker_id,
      encaissement_cents: input.reservationEncaissement.get(r.id) ?? 0,
      consumables_cents: r.consumables_cost_cents,
    }));

  const commissionsByMonth = commissionsByMonthFromLines(
    allSalonLines,
    input.serviceRates,
    input.workerRates,
    reservationMonthYm,
  );

  const { events } = buildTreasuryEvents(input);
  const treasuryCore = computeTreasury90({
    startYmd: input.settings.treasury_balance_date,
    startBalanceCents: input.settings.treasury_balance_cents,
    alertCents: input.settings.treasury_alert_cents,
    events,
    commissionsByMonth,
    commissionPaymentDay: input.settings.commission_payment_day,
  });

  const serviceProfitability = aggregateServiceProfitability(
    serviceProfitLines(input.reservations, input.reservationEncaissement, ym, input.serviceRates, input.workerRates),
  );

  return {
    month: ym,
    fixedChargesMonthlyCents,
    revenueCents,
    variableCostsCents,
    variableBreakdown: {
      commissions: salonVar.commissionCents,
      consumables: salonVar.consumablesCents,
      shopCogs,
    },
    projectedRevenueCents,
    breakEven,
    treasury: {
      ...treasuryCore,
      balanceCents: input.settings.treasury_balance_cents,
      alertCents: input.settings.treasury_alert_cents,
      startDate: input.settings.treasury_balance_date,
    },
    serviceProfitability,
  };
}