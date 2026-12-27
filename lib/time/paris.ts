const TZ = "Europe/Paris";

const PART_OPTS: Intl.DateTimeFormatOptions = {
  timeZone: TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
};

function partsMap(d: Date): Record<string, string> {
  return Object.fromEntries(new Intl.DateTimeFormat("en-US", PART_OPTS).formatToParts(d).map((p) => [p.type, p.value]));
}

/** Heure civile à Paris → instant UTC (y compris jours de changement d'heure). */
export function parisWallToUtc(ymd: string, hour: number, minute: number): Date {
  const [y, m, d] = ymd.split("-").map(Number);
  let utc = Date.UTC(y, m - 1, d, hour, minute, 0, 0);
  for (let i = 0; i < 4; i++) {
    const p = partsMap(new Date(utc));
    const actual = Date.UTC(
      Number(p.year),
      Number(p.month) - 1,
      Number(p.day),
      Number(p.hour),
      Number(p.minute),
      Number(p.second),
    );
    const target = Date.UTC(y, m - 1, d, hour, minute, 0);
    utc += target - actual;
  }
  return new Date(utc);
}

const DOW: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

/** Composantes calendrier / horloge à Paris pour un instant UTC. */
export function parisParts(d: Date): { ymd: string; dow: number; hour: number; minute: number } {
  const p = partsMap(d);
  const ymd = `${p.year}-${p.month}-${p.day}`;
  const wd = new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "short" }).format(d);
  return {
    ymd,
    dow: DOW[wd] ?? 0,
    hour: Number(p.hour),
    minute: Number(p.minute),
  };
}

function addCalendarDayYmd(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

/** Bornes UTC de la journée civile Paris (YYYY-MM-DD). */
export function parisDayBoundsUtc(ymd: string): { from: Date; to: Date } {
  const from = parisWallToUtc(ymd, 0, 0);
  const to = new Date(parisWallToUtc(addCalendarDayYmd(ymd), 0, 0).getTime() - 1);
  return { from, to };
}