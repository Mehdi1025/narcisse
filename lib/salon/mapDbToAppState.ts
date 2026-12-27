import type { AppState, Reservation, Worker } from "@/lib/app/types";

export type DbWorker = {
  id: string;
  name: string;
  first_name?: string | null;
  last_name?: string | null;
  initials: string;
  work_days: number[];
  hours_start: number;
  hours_end: number;
  service_ids: string[];
  skills: string[];
};

export type DbService = {
  id: string;
  name: string;
  pole: string;
  duration_minutes: number;
};

export type DbReservation = {
  id: string;
  client_id: string;
  service_id: string;
  start_at: string;
  end_at: string;
  worker_id: string | null;
  preference: string | null;
  status: string;
  source: string;
  note: string | null;
};

export type DbUnavailability = {
  id: string;
  worker_id: string;
  start_at: string;
  end_at: string;
  reason: string;
  status: string;
};

function workerDisplayName(w: DbWorker): string {
  const fromParts = [w.first_name, w.last_name].filter(Boolean).join(" ").trim();
  if (fromParts) return fromParts;
  return w.name;
}

export function mapWorker(w: DbWorker): Worker {
  return {
    id: w.id,
    name: workerDisplayName(w),
    initials: w.initials,
    days: w.work_days,
    hours: { start: Number(w.hours_start), end: Number(w.hours_end) },
    services: w.service_ids,
    skills: w.skills,
  };
}

export function mapReservation(r: DbReservation): Reservation {
  return {
    id: r.id,
    clientId: r.client_id,
    serviceId: r.service_id,
    start: r.start_at,
    end: r.end_at,
    workerId: r.worker_id,
    preference: r.preference,
    status: r.status as Reservation["status"],
    source: r.source as Reservation["source"],
    createdAt: "",
    note: r.note ?? undefined,
  };
}

export function buildSalonAppState(input: {
  workers: DbWorker[];
  services: DbService[];
  reservations: DbReservation[];
  unavailabilities: DbUnavailability[];
}): Pick<AppState, "workers" | "services" | "reservations" | "unavailabilities" | "clients"> {
  return {
    workers: input.workers.map(mapWorker),
    services: input.services.map((s) => ({
      id: s.id,
      name: s.name,
      pole: s.pole as AppState["services"][0]["pole"],
      duration: s.duration_minutes,
    })),
    clients: [],
    reservations: input.reservations.map(mapReservation),
    unavailabilities: input.unavailabilities.map((u) => ({
      id: u.id,
      workerId: u.worker_id,
      start: u.start_at,
      end: u.end_at,
      reason: u.reason,
      status: u.status as "en_attente" | "validee" | "refusee",
    })),
  };
}