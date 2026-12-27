import { estimateCommissionCents, resolveCommissionRate } from "./commissionEstimate";

export type SalonVariableLine = {
  reservation_id: string;
  service_id: string;
  worker_id: string | null;
  encaissement_cents: number;
  consumables_cents: number;
};

export type ShopCogsLine = {
  quantity: number;
  cost_cents: number;
};

export function sumShopCogs(lines: ShopCogsLine[]): number {
  return lines.reduce((s, l) => s + l.quantity * l.cost_cents, 0);
}

export function sumSalonVariableCosts(
  lines: SalonVariableLine[],
  serviceRates: { worker_id: string; service_id: string; rate: number }[],
  workerRates: Map<string, number | null>,
): { commissionCents: number; consumablesCents: number; total: number } {
  let commissionCents = 0;
  let consumablesCents = 0;
  for (const l of lines) {
    consumablesCents += l.consumables_cents;
    if (l.worker_id && l.encaissement_cents > 0) {
      const rate = resolveCommissionRate(l.service_id, l.worker_id, serviceRates, workerRates);
      if (rate != null) {
        commissionCents += estimateCommissionCents(l.encaissement_cents, rate);
      }
    }
  }
  return { commissionCents, consumablesCents, total: commissionCents + consumablesCents };
}

export function commissionsByMonthFromLines(
  lines: SalonVariableLine[],
  serviceRates: { worker_id: string; service_id: string; rate: number }[],
  workerRates: Map<string, number | null>,
  reservationMonthYm: (reservationId: string) => string,
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const l of lines) {
    if (!l.worker_id || l.encaissement_cents <= 0) continue;
    const rate = resolveCommissionRate(l.service_id, l.worker_id, serviceRates, workerRates);
    if (rate == null) continue;
    const ym = reservationMonthYm(l.reservation_id);
    const c = estimateCommissionCents(l.encaissement_cents, rate);
    out[ym] = (out[ym] ?? 0) + c;
  }
  return out;
}