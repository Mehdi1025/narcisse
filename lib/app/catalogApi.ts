import type { Service, Worker } from "@/lib/app/types";

export async function fetchSalonCatalog(): Promise<{ workers: Worker[]; services: Service[] }> {
  const res = await fetch("/api/salon/catalog", { credentials: "same-origin" });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error ?? "Catalogue introuvable");
  return { workers: json.workers ?? [], services: json.services ?? [] };
}

export type PublicWorkerOption = { id: string; name: string };

export async function fetchPublicSalonWorkers(): Promise<PublicWorkerOption[]> {
  const res = await fetch("/api/public/salon/workers");
  const json = await res.json();
  if (!res.ok) throw new Error(json.error ?? "Équipe introuvable");
  return json.workers ?? [];
}