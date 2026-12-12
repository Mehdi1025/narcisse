import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { mapDbServices, mapDbWorkers } from "@/lib/salon/mapCatalog";
import type { DbService, DbWorker } from "@/lib/salon/mapDbToAppState";

export async function loadSalonCatalogFromDb() {
  const db = createAdminClient();
  const [workersRes, servicesRes] = await Promise.all([
    db.from("workers").select("*").order("id"),
    db.from("services").select("*").order("pole").order("name"),
  ]);
  if (workersRes.error) throw new Error(workersRes.error.message);
  if (servicesRes.error) throw new Error(servicesRes.error.message);

  return {
    workers: mapDbWorkers((workersRes.data ?? []) as DbWorker[]),
    services: mapDbServices((servicesRes.data ?? []) as DbService[]),
  };
}