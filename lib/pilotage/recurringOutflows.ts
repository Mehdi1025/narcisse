import { isRecurringChargeDueMonth, type RecurringFrequency } from "./recurringDueMonth";

export type RecurringChargeOutflowInput = {
  amount_cents: number;
  frequency: RecurringFrequency;
  due_day: number;
  start_date: string;
  end_date: string | null;
  active: boolean;
};

function daysBetweenYmd(from: string, to: string): string[] {
  const out: string[] = [];
  let cur = from;
  while (cur <= to) {
    out.push(cur);
    const [y, m, d] = cur.split("-").map(Number);
    const next = new Date(Date.UTC(y, m - 1, d + 1));
    cur = `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}-${String(next.getUTCDate()).padStart(2, "0")}`;
  }
  return out;
}

function monthStartFromYmd(ymd: string): Date {
  const [y, m] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1));
}

/** Sorties charges fixes : montant négatif appliqué le jour d'échéance (due_day) si le mois est dû. */
export function recurringChargeOutflows(
  charges: RecurringChargeOutflowInput[],
  fromYmd: string,
  toYmd: string,
): { ymd: string; amount_cents: number }[] {
  const events: { ymd: string; amount_cents: number }[] = [];
  const monthsSeen = new Set<string>();

  for (const ymd of daysBetweenYmd(fromYmd, toYmd)) {
    const ym = ymd.slice(0, 7);
    if (monthsSeen.has(ym)) continue;
    monthsSeen.add(ym);
    const ms = monthStartFromYmd(`${ym}-01`);
    for (const c of charges) {
      if (!c.active) continue;
      const start = new Date(c.start_date + "T12:00:00Z");
      if (!isRecurringChargeDueMonth(c.frequency, start, ms)) continue;
      if (ymd.slice(0, 7) !== ym) continue;
      const dueYmd = `${ym}-${String(c.due_day).padStart(2, "0")}`;
      if (dueYmd < fromYmd || dueYmd > toYmd) continue;
      if (c.end_date && dueYmd > c.end_date) continue;
      if (dueYmd < c.start_date) continue;
      events.push({ ymd: dueYmd, amount_cents: -c.amount_cents });
    }
  }

  // Re-scan per day for due_day within range (monthsSeen approach missed per-charge due days)
  events.length = 0;
  for (const c of charges) {
    if (!c.active) continue;
    let curYm = fromYmd.slice(0, 7);
    const endYm = toYmd.slice(0, 7);
    while (curYm <= endYm) {
      const ms = monthStartFromYmd(`${curYm}-01`);
      const start = new Date(c.start_date + "T12:00:00Z");
      if (isRecurringChargeDueMonth(c.frequency, start, ms)) {
        const dueYmd = `${curYm}-${String(c.due_day).padStart(2, "0")}`;
        if (dueYmd >= fromYmd && dueYmd <= toYmd) {
          if (!c.end_date || dueYmd <= c.end_date) {
            if (dueYmd >= c.start_date) {
              events.push({ ymd: dueYmd, amount_cents: -c.amount_cents });
            }
          }
        }
      }
      const [y, m] = curYm.split("-").map(Number);
      const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
      curYm = next;
    }
  }

  return events;
}