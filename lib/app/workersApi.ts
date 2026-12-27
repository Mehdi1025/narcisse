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
    first_name?: string;
    last_name?: string;
  },
): Promise<{ worker: Worker; futureAppointmentsCount?: number }> {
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