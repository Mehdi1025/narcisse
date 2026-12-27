import { parisParts, parisWallToUtc } from "@/lib/time/paris";

/** Premier instant du mois civil (Paris) et borne exclue du mois suivant. */
export function parisMonthBoundsUtc(ym: string): { startUtc: Date; endExclusiveUtc: Date } {
  const [y, m] = ym.split("-").map(Number);
  const nextY = m === 12 ? y + 1 : y;
  const nextM = m === 12 ? 1 : m + 1;
  const startUtc = parisWallToUtc(`${y}-${String(m).padStart(2, "0")}-01`, 0, 0);
  const endExclusiveUtc = parisWallToUtc(`${nextY}-${String(nextM).padStart(2, "0")}-01`, 0, 0);
  return { startUtc, endExclusiveUtc };
}

export function isInstantInParisMonth(iso: string, ym: string): boolean {
  return parisParts(new Date(iso)).ymd.startsWith(ym);
}

export function ymdInParisMonth(ymd: string, ym: string): boolean {
  return ymd.startsWith(ym);
}

export function addMonthsYmd(ymd: string, months: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + months, d));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

export function prevMonthsYm(ym: string, count: number): string[] {
  const [y, m] = ym.split("-").map(Number);
  const out: string[] = [];
  for (let i = 1; i <= count; i++) {
    let mm = m - i;
    let yy = y;
    while (mm < 1) {
      mm += 12;
      yy -= 1;
    }
    out.push(`${yy}-${String(mm).padStart(2, "0")}`);
  }
  return out;
}