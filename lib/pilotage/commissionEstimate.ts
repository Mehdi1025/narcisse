/** Aligné sur SQL round(base * rate / 100) pour l'estimation pilotage. */
export function estimateCommissionCents(baseCents: number, ratePercent: number): number {
  if (baseCents <= 0) return 0;
  return Math.round((baseCents * ratePercent) / 100);
}

export function resolveCommissionRate(
  serviceId: string,
  workerId: string,
  serviceRates: { worker_id: string; service_id: string; rate: number }[],
  workerRates: Map<string, number | null>,
): number | null {
  const specific = serviceRates.find((r) => r.worker_id === workerId && r.service_id === serviceId);
  if (specific) return Number(specific.rate);
  const w = workerRates.get(workerId);
  return w ?? null;
}