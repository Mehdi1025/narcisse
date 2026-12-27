import { addMonthsYmd } from "./parisMonth";

export type TreasuryEvent = { ymd: string; amount_cents: number };

export type Treasury90Input = {
  startYmd: string;
  startBalanceCents: number;
  alertCents: number;
  horizonDays?: number;
  events: TreasuryEvent[];
  /** Commissions estimées par mois YYYY-MM, payées le jour commissionPaymentDay du mois M+1 */
  commissionsByMonth: Record<string, number>;
  commissionPaymentDay: number;
};

export type TreasuryDayPoint = { ymd: string; balance_cents: number };

export type Treasury90Result = {
  series: TreasuryDayPoint[];
  alertDate: string | null;
  endBalanceCents: number;
};

function addDaysYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

export function computeTreasury90(input: Treasury90Input): Treasury90Result {
  const horizon = input.horizonDays ?? 90;
  const endYmd = addDaysYmd(input.startYmd, horizon - 1);
  const byDay = new Map<string, number>();

  for (const e of input.events) {
    if (e.ymd < input.startYmd || e.ymd > endYmd) continue;
    byDay.set(e.ymd, (byDay.get(e.ymd) ?? 0) + e.amount_cents);
  }

  for (const [ym, comm] of Object.entries(input.commissionsByMonth)) {
    if (comm <= 0) continue;
    const payMonth = addMonthsYmd(`${ym}-01`, 1).slice(0, 7);
    const payYmd = `${payMonth}-${String(input.commissionPaymentDay).padStart(2, "0")}`;
    if (payYmd >= input.startYmd && payYmd <= endYmd) {
      byDay.set(payYmd, (byDay.get(payYmd) ?? 0) - comm);
    }
  }

  const series: TreasuryDayPoint[] = [];
  let balance = input.startBalanceCents;
  let alertDate: string | null = null;
  let cur = input.startYmd;

  while (cur <= endYmd) {
    balance += byDay.get(cur) ?? 0;
    series.push({ ymd: cur, balance_cents: balance });
    if (alertDate == null && input.alertCents > 0 && balance < input.alertCents) {
      alertDate = cur;
    }
    cur = addDaysYmd(cur, 1);
  }

  return { series, alertDate, endBalanceCents: balance };
}