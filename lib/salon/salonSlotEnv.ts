import { parisParts, parisWallToUtc } from "@/lib/time/paris";

export type SalonOpeningHourRow = {
  dow: number;
  open_time: string | null;
  close_time: string | null;
  closed: boolean;
};

export type SalonClosureRow = {
  id?: string;
  start_at: string;
  end_at: string;
  reason?: string;
};

export type SalonReservationPolicy = {
  minLeadMinutes: number;
  horizonDays: number;
};

export function parseSalonTimeToHours(t: string): number {
  const [h, m] = t.split(":").map(Number);
  return (h ?? 0) + (m ?? 0) / 60;
}

export function slotWithinOpeningHours(
  startUtc: Date,
  endUtc: Date,
  hours: SalonOpeningHourRow[],
): boolean {
  const start = parisParts(startUtc);
  const end = parisParts(endUtc);
  const oh = hours.find((h) => h.dow === start.dow);
  if (!oh || oh.closed || !oh.open_time || !oh.close_time) return false;
  const h0 = start.hour + start.minute / 60;
  const h1 = end.hour + end.minute / 60 + (end.ymd !== start.ymd ? 24 : 0);
  const hOpen = parseSalonTimeToHours(oh.open_time.slice(0, 8));
  const hClose = parseSalonTimeToHours(oh.close_time.slice(0, 8));
  return h0 >= hOpen && h1 <= hClose;
}

export function slotOverlapsClosure(
  startUtc: Date,
  endUtc: Date,
  closures: SalonClosureRow[],
): boolean {
  const s = startUtc.getTime();
  const e = endUtc.getTime();
  return closures.some((c) => {
    const cs = new Date(c.start_at).getTime();
    const ce = new Date(c.end_at).getTime();
    return s < ce && e > cs;
  });
}

/** Fenêtre du jour (Paris) = intersection horaire worker × ouverture salon. */
export function effectiveSalonDayWindow(
  dateYmd: string,
  workerStartH: number,
  workerEndH: number,
  hours: SalonOpeningHourRow[],
): { startH: number; startM: number; endH: number; endM: number } | null {
  const noon = parisWallToUtc(dateYmd, 12, 0);
  const dow = parisParts(noon).dow;
  const oh = hours.find((h) => h.dow === dow);
  if (!oh || oh.closed || !oh.open_time || !oh.close_time) return null;
  const salonOpen = parseSalonTimeToHours(oh.open_time.slice(0, 8));
  const salonClose = parseSalonTimeToHours(oh.close_time.slice(0, 8));
  const startH = Math.max(workerStartH, salonOpen);
  const endH = Math.min(workerEndH, salonClose);
  if (endH - startH < 0.01) return null;
  return {
    startH: Math.floor(startH),
    startM: Math.round((startH % 1) * 60),
    endH: Math.floor(endH),
    endM: Math.round((endH % 1) * 60),
  };
}