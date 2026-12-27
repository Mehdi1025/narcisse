import "server-only";
import type { createAdminClient } from "@/lib/supabase/admin";

type AdminDb = ReturnType<typeof createAdminClient>;

export type ClosureImpactedReservation = {
  id: string;
  start_at: string;
  end_at: string;
  status: string;
  worker_id: string | null;
  service_id: string;
  client_id: string;
  client_name: string;
};

export async function listReservationsOverlappingClosure(
  db: AdminDb,
  startAt: string,
  endAt: string,
): Promise<ClosureImpactedReservation[]> {
  const { data, error } = await db
    .from("reservations")
    .select("id, start_at, end_at, status, worker_id, service_id, client_id")
    .neq("status", "annulee")
    .lt("start_at", endAt)
    .gt("end_at", startAt)
    .gte("start_at", new Date().toISOString())
    .order("start_at");
  if (error) throw new Error(error.message);

  const rows = data ?? [];
  const clientIds = [...new Set(rows.map((r) => r.client_id))];
  const { data: clients } = clientIds.length
    ? await db.from("clients").select("id, name").in("id", clientIds)
    : { data: [] };
  const names = new Map((clients ?? []).map((c) => [c.id, c.name]));

  return rows.map((r) => ({
    id: r.id,
    start_at: r.start_at,
    end_at: r.end_at,
    status: r.status,
    worker_id: r.worker_id,
    service_id: r.service_id,
    client_id: r.client_id,
    client_name: names.get(r.client_id) ?? "—",
  }));
}

/** Tente une autre affectation avant d'activer la fermeture (même créneau). */
export async function reassignBeforeClosure(
  db: AdminDb,
  reservations: ClosureImpactedReservation[],
): Promise<{ reassigned: string[]; toAssign: string[] }> {
  const reassigned: string[] = [];
  const toAssign: string[] = [];

  for (const r of reservations) {
    const { data: workerId, error } = await db.rpc("salon_pick_auto_worker", {
      p_service_id: r.service_id,
      p_start: r.start_at,
      p_end: r.end_at,
    });
    if (error) throw new Error(error.message);

    const pick = typeof workerId === "string" ? workerId : null;
    if (pick && pick !== r.worker_id) {
      const { error: assignErr } = await db.rpc("assign_salon_reservation", {
        p_reservation_id: r.id,
        p_worker_id: pick,
      });
      if (assignErr) {
        toAssign.push(r.id);
        await db
          .from("reservations")
          .update({ worker_id: null, status: "a_affecter" })
          .eq("id", r.id);
      } else {
        reassigned.push(r.id);
      }
    } else if (r.status === "confirmee" || r.worker_id) {
      toAssign.push(r.id);
      await db
        .from("reservations")
        .update({ worker_id: null, status: "a_affecter" })
        .eq("id", r.id);
    }
  }

  return { reassigned, toAssign };
}