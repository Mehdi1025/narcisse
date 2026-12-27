export type ServiceProfitLineInput = {
  service_id: string;
  service_name: string;
  reservation_id: string;
  duration_minutes: number;
  revenue_cents: number;
  commission_cents: number;
  consumables_cents: number;
};

export type ServiceProfitRow = {
  service_id: string;
  service_name: string;
  reservation_count: number;
  hours: number;
  revenue_cents: number;
  revenue_per_hour_cents: number;
  commission_cents: number;
  consumables_cents: number;
  margin_cents: number;
  margin_per_hour_cents: number;
  needs_review: boolean;
};

export function aggregateServiceProfitability(lines: ServiceProfitLineInput[]): ServiceProfitRow[] {
  const byService = new Map<string, ServiceProfitLineInput[]>();
  for (const l of lines) {
    const arr = byService.get(l.service_id) ?? [];
    arr.push(l);
    byService.set(l.service_id, arr);
  }

  const rows: ServiceProfitRow[] = [];
  for (const [serviceId, group] of byService) {
    const minutes = group.reduce((s, g) => s + g.duration_minutes, 0);
    const hours = minutes / 60;
    const revenue = group.reduce((s, g) => s + g.revenue_cents, 0);
    const commission = group.reduce((s, g) => s + g.commission_cents, 0);
    const consumables = group.reduce((s, g) => s + g.consumables_cents, 0);
    const margin = revenue - commission - consumables;
    rows.push({
      service_id: serviceId,
      service_name: group[0].service_name,
      reservation_count: group.length,
      hours,
      revenue_cents: revenue,
      revenue_per_hour_cents: hours > 0 ? Math.round(revenue / hours) : 0,
      commission_cents: commission,
      consumables_cents: consumables,
      margin_cents: margin,
      margin_per_hour_cents: hours > 0 ? Math.round(margin / hours) : 0,
      needs_review: false,
    });
  }

  rows.sort((a, b) => b.margin_per_hour_cents - a.margin_per_hour_cents);
  const cutoff = Math.floor(rows.length / 4);
  if (cutoff > 0) {
    const threshold = rows[rows.length - cutoff].margin_per_hour_cents;
    for (const r of rows) {
      if (r.margin_per_hour_cents <= threshold) r.needs_review = true;
    }
  }

  return rows;
}