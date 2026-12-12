import "server-only";
import { sendWorkshopReminderEmail } from "@/lib/email/sendWorkshopReminder";
import { createAdminClient } from "@/lib/supabase/admin";

export type WorkshopReminderRunResult = {
  candidates: number;
  sent: number;
  failed: number;
};

/** Envoie les rappels J-1 (fuseau Europe/Paris, statut registered). */
export async function runWorkshopReminders(): Promise<WorkshopReminderRunResult> {
  const db = createAdminClient();
  const { data: ids, error } = await db.rpc("list_workshop_reminder_registration_ids");
  if (error) {
    console.error("list_workshop_reminder_registration_ids", error.message);
    return { candidates: 0, sent: 0, failed: 0 };
  }

  const list = (ids ?? []) as string[];
  let sent = 0;
  let failed = 0;

  for (const id of list) {
    try {
      const r = await sendWorkshopReminderEmail(id);
      if (r.sent) sent += 1;
      else failed += 1;
    } catch (e) {
      failed += 1;
      console.error("workshop_reminder_email", id, e instanceof Error ? e.message : e);
    }
  }

  return { candidates: list.length, sent, failed };
}