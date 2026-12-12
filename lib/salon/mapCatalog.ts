import type { Service, Worker } from "@/lib/app/types";
import type { DbService, DbWorker } from "@/lib/salon/mapDbToAppState";
import { mapWorker } from "@/lib/salon/mapDbToAppState";

const POLES = new Set(["mentale", "physique", "sociale"]);

export function mapDbServices(rows: DbService[]): Service[] {
  return rows.map((s) => ({
    id: s.id,
    name: s.name,
    pole: POLES.has(s.pole) ? (s.pole as Service["pole"]) : "physique",
    duration: s.duration_minutes,
  }));
}

export function mapDbWorkers(rows: DbWorker[]): Worker[] {
  return rows.map(mapWorker);
}