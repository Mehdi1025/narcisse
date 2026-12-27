import type { Worker, WorkerId } from "./types";

export async function patchWorker(body: {
  id: WorkerId;
  boutique?: boolean;
  service_ids?: string[];
  work_days?: number[];
  hours_start?: number;
  hours_end?: number;
}): Promise<{ worker: Worker; futureAppointmentsCount?: number }> {
  const res = await fetch("/api/admin/workers", {
    method: "PATCH",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error ?? "Mise à jour impossible");
  return json;
}