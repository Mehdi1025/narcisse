import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

const BAN_HOURS = 876_000;

export type ImpactedReservation = {
  id: string;
  start_at: string;
  end_at: string;
  service_id: string;
  client_id: string;
};

export async function listFutureConfirmedReservations(
  db: SupabaseClient<Database>,
  workerId: string,
): Promise<ImpactedReservation[]> {
  const { data, error } = await db
    .from("reservations")
    .select("id, start_at, end_at, service_id, client_id")
    .eq("worker_id", workerId)
    .eq("status", "confirmee")
    .gt("start_at", new Date().toISOString())
    .order("start_at");
  if (error) throw new Error(error.message);
  return (data ?? []) as ImpactedReservation[];
}

/** Désactivation C4 : ban Auth, RDV → à affecter, notifications admin. */
export async function deactivatePrestataire(
  db: SupabaseClient<Database>,
  workerId: string,
): Promise<{ impacted: ImpactedReservation[] }> {
  const impacted = await listFutureConfirmedReservations(db, workerId);

  const { data: profile } = await db.from("profiles").select("id").eq("worker_id", workerId).eq("role", "employee").maybeSingle();

  if (profile?.id) {
    const { error: banErr } = await db.auth.admin.updateUserById(profile.id, { ban_duration: `${BAN_HOURS}h` });
    if (banErr) throw new Error(banErr.message);
  }

  for (const r of impacted) {
    const { error: upErr } = await db
      .from("reservations")
      .update({ status: "a_affecter", worker_id: null })
      .eq("id", r.id);
    if (upErr) throw new Error(upErr.message);

    const when = new Date(r.start_at).toLocaleString("fr-FR", { timeZone: "Europe/Paris" });
    await db.from("notifications").insert({
      recipient: "admin",
      body: `RDV à réaffecter (${when}) — prestataire désactivée.`,
    });
  }

  const { error: wErr } = await db
    .from("workers")
    .update({
      active: false,
      bookable_online: false,
      deactivated_at: new Date().toISOString(),
    })
    .eq("id", workerId);
  if (wErr) throw new Error(wErr.message);

  return { impacted };
}

/** Réactivation : lever le ban Auth. */
export async function reactivatePrestataire(db: SupabaseClient<Database>, workerId: string): Promise<void> {
  const { data: profile } = await db.from("profiles").select("id").eq("worker_id", workerId).eq("role", "employee").maybeSingle();

  if (profile?.id) {
    const { error: banErr } = await db.auth.admin.updateUserById(profile.id, { ban_duration: "none" });
    if (banErr) throw new Error(banErr.message);
  }

  const { error: wErr } = await db
    .from("workers")
    .update({ active: true, deactivated_at: null })
    .eq("id", workerId);
  if (wErr) throw new Error(wErr.message);
}