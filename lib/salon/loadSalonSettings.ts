import "server-only";
import { HORIZON_DAYS, MIN_LEAD_MIN } from "@/lib/salon/constants";
import type { SalonClosureRow, SalonOpeningHourRow, SalonReservationPolicy } from "@/lib/salon/salonSlotEnv";
import type { createAdminClient } from "@/lib/supabase/admin";

type AdminDb = ReturnType<typeof createAdminClient>;

async function readSettingInt(db: AdminDb, key: string, fallback: number): Promise<number> {
  const { data } = await db.from("shop_settings").select("value").eq("key", key).maybeSingle();
  const v = data?.value;
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    const n = Number.parseInt(v, 10);
    return Number.isFinite(n) ? n : fallback;
  }
  return fallback;
}

export async function loadSalonReservationPolicy(db: AdminDb): Promise<SalonReservationPolicy> {
  const [minLeadMinutes, horizonDays] = await Promise.all([
    readSettingInt(db, "salon_min_lead_minutes", MIN_LEAD_MIN),
    readSettingInt(db, "salon_horizon_days", HORIZON_DAYS),
  ]);
  return { minLeadMinutes, horizonDays };
}

export async function loadSalonOpeningHours(db: AdminDb): Promise<SalonOpeningHourRow[]> {
  const { data, error } = await db.from("salon_opening_hours").select("dow, open_time, close_time, closed").order("dow");
  if (error) throw new Error(error.message);
  return (data ?? []) as SalonOpeningHourRow[];
}

export async function loadSalonClosuresInRange(
  db: AdminDb,
  fromIso: string,
  toIso: string,
): Promise<SalonClosureRow[]> {
  const { data, error } = await db
    .from("salon_closures")
    .select("id, start_at, end_at, reason")
    .lte("start_at", toIso)
    .gte("end_at", fromIso)
    .order("start_at");
  if (error) throw new Error(error.message);
  return (data ?? []) as SalonClosureRow[];
}

export async function loadSalonCancelMinHours(db: AdminDb): Promise<number> {
  return readSettingInt(db, "salon_cancel_min_hours", 24);
}

export type SalonSlotConfig = {
  policy: SalonReservationPolicy;
  openingHours: SalonOpeningHourRow[];
  closures: SalonClosureRow[];
};

export async function loadSalonSlotConfig(db: AdminDb, range?: { from: string; to: string }): Promise<SalonSlotConfig> {
  const from = range?.from ?? new Date().toISOString();
  const to = range?.to ?? new Date(Date.now() + 120 * 86400_000).toISOString();
  const [policy, openingHours, closures] = await Promise.all([
    loadSalonReservationPolicy(db),
    loadSalonOpeningHours(db),
    loadSalonClosuresInRange(db, from, to),
  ]);
  return { policy, openingHours, closures };
}