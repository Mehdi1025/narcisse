import { isRecurringChargeDueMonth, type RecurringFrequency } from "./recurringDueMonth";

export type RecurringChargeInput = {
  amount_cents: number;
  frequency: RecurringFrequency;
  start_date: string;
  end_date: string | null;
  active: boolean;
};

/** Charges fixes du mois = somme des échéances dues ce mois-là (pas une simple prorata). */
export function fixedChargesDueInMonth(charges: RecurringChargeInput[], monthStart: Date): number {
  let total = 0;
  for (const c of charges) {
    if (!c.active) continue;
    const start = new Date(c.start_date + "T12:00:00Z");
    const monthIdx = monthStart.getUTCFullYear() * 12 + monthStart.getUTCMonth();
    const startIdx = start.getUTCFullYear() * 12 + start.getUTCMonth();
    if (monthIdx < startIdx) continue;
    if (c.end_date) {
      const end = new Date(c.end_date + "T12:00:00Z");
      const endIdx = end.getUTCFullYear() * 12 + end.getUTCMonth();
      if (monthIdx > endIdx) continue;
    }
    if (isRecurringChargeDueMonth(c.frequency, start, monthStart)) {
      total += c.amount_cents;
    }
  }
  return total;
}

/** Équivalent mensuel lissé (trésorerie / point mort agrégé). */
export function monthlyEquivalentFixed(charges: RecurringChargeInput[]): number {
  let total = 0;
  for (const c of charges) {
    if (!c.active) continue;
    if (c.frequency === "mensuelle") total += c.amount_cents;
    else if (c.frequency === "trimestrielle") total += Math.round(c.amount_cents / 3);
    else total += Math.round(c.amount_cents / 12);
  }
  return total;
}