import type { Worker, WorkerId } from "./types";

export async function patchPrestataire(
  id: WorkerId,
  body: {
    service_ids?: string[];
    work_days?: number[];
    hours_start?: number;
    hours_end?: number;
    active?: boolean;
    bookable_online?: boolean;
    confirm_deactivation?: boolean;
    first_name?: string;
    last_name?: string;
    email?: string;
    phone?: string | null;
    color?: string | null;
    commission_rate?: number | null;
    service_rates?: { service_id: string; rate: number }[];
  },
): Promise<{ worker: Worker; futureAppointmentsCount?: number; impactedReservations?: unknown[] }> {
  const res = await fetch(`/api/admin/prestataires/${encodeURIComponent(id)}`, {
    method: "PATCH",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error ?? "Mise à jour impossible");
  return json;
}

/** @deprecated Utiliser patchPrestataire */
export const patchWorker = patchPrestataire;