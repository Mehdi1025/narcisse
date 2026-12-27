/** Aligné sur public.is_recurring_charge_due_month (050) — trésorerie / point mort R4. */

export type RecurringFrequency = "mensuelle" | "trimestrielle" | "annuelle";

function monthIndex(d: Date): number {
  return d.getUTCFullYear() * 12 + (d.getUTCMonth() + 1);
}

export function isRecurringChargeDueMonth(
  frequency: RecurringFrequency,
  startDate: Date,
  month: Date,
): boolean {
  if (frequency === "mensuelle") return true;
  const step = frequency === "trimestrielle" ? 3 : 12;
  const diff = monthIndex(month) - monthIndex(startDate);
  return diff % step === 0;
}