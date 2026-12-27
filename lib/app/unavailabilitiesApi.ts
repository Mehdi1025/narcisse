import type { Unavailability } from "./types";

export type ApiUnavailability = {
  id: string;
  worker_id: string;
  start_at: string;
  end_at: string;
  reason: string;
  status: Unavailability["status"];
};

function mapRow(r: ApiUnavailability): Unavailability {
  return {
    id: r.id,
    workerId: r.worker_id,
    start: r.start_at,
    end: r.end_at,
    reason: r.reason,
    status: r.status,
  };
}

export type UnavailabilityScope = "admin" | "prestataire";

export async function fetchUnavailabilities(scope: UnavailabilityScope, status?: string): Promise<Unavailability[]> {
  const base = scope === "admin" ? "/api/admin/absences" : "/api/prestataire/absences";
  const q = status ? `?status=${encodeURIComponent(status)}` : "";
  const res = await fetch(`${base}${q}`, { credentials: "same-origin" });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error ?? "Chargement impossible");
  return (json.unavailabilities as ApiUnavailability[]).map(mapRow);
}

export async function requestUnavailability(body: {
  start_at: string;
  end_at: string;
  reason: string;
}): Promise<void> {
  const res = await fetch("/api/prestataire/absences", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error ?? "Envoi impossible");
}

export async function decideUnavailability(
  id: string,
  approve: boolean,
): Promise<{ impactedReservationIds?: string[] }> {
  const res = await fetch(`/api/admin/absences/${id}`, {
    method: "PATCH",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ approve }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error ?? "Décision impossible");
  return { impactedReservationIds: json.impactedReservationIds };
}