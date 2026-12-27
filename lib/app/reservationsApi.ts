import type { Client, Reservation, ReservationStatus, WorkerId } from "@/lib/app/types";

export type ApiReservationRow = {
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
  created_at: string;
  clients?: { name: string; phone: string; email: string | null } | null;
};

export function reservationFetchWindow(): { from: string; to: string } {
  const from = new Date();
  from.setDate(from.getDate() - 30);
  from.setHours(0, 0, 0, 0);
  const to = new Date();
  to.setDate(to.getDate() + 120);
  to.setHours(23, 59, 59, 999);
  return { from: from.toISOString(), to: to.toISOString() };
}

export function mapApiRows(rows: ApiReservationRow[]): { reservations: Reservation[]; clients: Client[] } {
  const clients: Client[] = [];
  const seen = new Set<string>();

  const reservations: Reservation[] = rows.map((r) => {
    if (!seen.has(r.client_id) && r.clients) {
      seen.add(r.client_id);
      clients.push({
        id: r.client_id,
        name: r.clients.name,
        phone: r.clients.phone || "—",
      });
    }
    return {
      id: r.id,
      clientId: r.client_id,
      serviceId: r.service_id,
      start: r.start_at,
      end: r.end_at,
      workerId: (r.worker_id as WorkerId | null) ?? null,
      preference: (r.preference as WorkerId | null) ?? null,
      status: r.status as ReservationStatus,
      source: r.source as Reservation["source"],
      createdAt: r.created_at,
      note: r.note ?? undefined,
    };
  });

  return { reservations, clients };
}

export async function fetchReservations(): Promise<{ reservations: Reservation[]; clients: Client[] }> {
  const { from, to } = reservationFetchWindow();
  const q = new URLSearchParams({ from, to });
  const res = await fetch(`/api/reservations?${q}`, { credentials: "same-origin" });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error ?? "Chargement des réservations impossible");
  return mapApiRows((json.reservations ?? []) as ApiReservationRow[]);
}

export type CreateReservationResult = {
  preferenceUnavailable?: boolean;
  status?: string;
};

export async function apiCreateReservation(body: {
  clientName: string;
  phone: string;
  email: string;
  serviceId: string;
  startAt: string;
  preference: WorkerId | null;
}): Promise<CreateReservationResult> {
  const res = await fetch("/api/reservations", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error ?? "Création impossible");
  return {
    preferenceUnavailable: Boolean(json.preferenceUnavailable),
    status: typeof json.status === "string" ? json.status : undefined,
  };
}

export async function apiAssignReservation(id: string, workerId: WorkerId): Promise<void> {
  const res = await fetch(`/api/reservations/${id}`, {
    method: "PATCH",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ assignWorkerId: workerId }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error ?? "Affectation impossible");
}

export async function apiPatchReservationStatus(
  id: string,
  status: ReservationStatus,
  note?: string,
  payment?: { amount_cents: number; payment_method: "carte" | "especes" | "autre" | "offert" },
): Promise<void> {
  const res = await fetch(`/api/reservations/${id}`, {
    method: "PATCH",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      status,
      note,
      amount_cents: payment?.amount_cents,
      payment_method: payment?.payment_method,
    }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error ?? "Mise à jour impossible");
}