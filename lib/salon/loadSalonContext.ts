import "server-only";
import { loadSalonSlotConfig } from "@/lib/salon/loadSalonSettings";
import { createAdminClient } from "@/lib/supabase/admin";
import { buildSalonAppState, type DbReservation, type DbService, type DbUnavailability, type DbWorker } from "@/lib/salon/mapDbToAppState";

export async function loadSalonContext(opts?: { from?: string; to?: string }) {
  const db = createAdminClient();
  const from = opts?.from ?? new Date(Date.now() - 86400_000).toISOString();
  const to = opts?.to ?? new Date(Date.now() + 60 * 86400_000).toISOString();

  const slotConfig = await loadSalonSlotConfig(db, { from, to });

  const [workersRes, servicesRes, resRes, unavRes] = await Promise.all([
    db.from("workers").select("*"),
    db.from("services").select("*").order("pole").order("name"),
    db
      .from("reservations")
      .select("*")
      .gte("start_at", from)
      .lte("start_at", to)
      .neq("status", "annulee"),
    db.from("unavailabilities").select("*").eq("status", "validee").lte("start_at", to).gte("end_at", from),
  ]);

  const workers = (workersRes.data ?? []) as DbWorker[];
  const services = (servicesRes.data ?? []) as DbService[];
  const reservations = (resRes.data ?? []) as DbReservation[];
  const unavailabilities = (unavRes.data ?? []) as DbUnavailability[];

  return {
    state: buildSalonAppState({ workers, services, reservations, unavailabilities }),
    services,
    workers,
    slotConfig,
  };
}