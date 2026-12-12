import "server-only";
import { sendWorkshopConfirmationEmail } from "@/lib/email/sendWorkshopConfirmation";
import { createAdminClient } from "@/lib/supabase/admin";

/** Promeut la première personne en liste d'attente si une place est libre. */
export async function tryPromoteWorkshopWaitlist(workshopId: string): Promise<string | null> {
  const db = createAdminClient();
  const { data, error } = await db.rpc("promote_workshop_waitlist", { p_workshop_id: workshopId });
  if (error) {
    console.error("promote_workshop_waitlist", error.message);
    return null;
  }
  const id = typeof data === "string" ? data : null;
  if (!id) return null;
  try {
    await sendWorkshopConfirmationEmail(id, { force: true });
  } catch (e) {
    console.error("workshop_promotion_email", e instanceof Error ? e.message : e);
  }
  return id;
}

export function shouldPromoteAfterCancellation(previousStatus: string): boolean {
  return previousStatus === "registered" || previousStatus === "attended";
}