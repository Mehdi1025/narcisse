import "server-only";
import type { createAdminClient } from "@/lib/supabase/admin";

type AdminDb = ReturnType<typeof createAdminClient>;

export async function clientHasUpcomingCommitments(
  db: AdminDb,
  clientId: string,
  email: string | null,
): Promise<{ blocked: boolean; reason?: string }> {
  const now = new Date().toISOString();

  const { count: resCount } = await db
    .from("reservations")
    .select("id", { count: "exact", head: true })
    .eq("client_id", clientId)
    .neq("status", "annulee")
    .gte("start_at", now);
  if (resCount && resCount > 0) {
    return { blocked: true, reason: "Cette cliente a encore des rendez-vous à venir." };
  }

  const em = email?.trim().toLowerCase();
  if (em) {
    const { data: regs } = await db.from("workshop_registrations").select("workshop_id, status").eq("email", em);
    const workshopIds = [
      ...new Set((regs ?? []).filter((r) => r.status !== "cancelled").map((r) => r.workshop_id)),
    ];
    if (workshopIds.length) {
      const { count } = await db
        .from("workshops")
        .select("id", { count: "exact", head: true })
        .in("id", workshopIds)
        .gte("starts_at", now);
      if (count && count > 0) {
        return { blocked: true, reason: "Inscription à un atelier à venir sur cet e-mail." };
      }
    }
  }

  return { blocked: false };
}