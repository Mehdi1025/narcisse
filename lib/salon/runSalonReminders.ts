import "server-only";
import { sendSalonReminderEmail } from "@/lib/email/sendSalonReminder";
import { createAdminClient } from "@/lib/supabase/admin";

export type SalonReminderRunResult = {
  candidates: number;
  sent: number;
  failed: number;
};

export async function runSalonReminders(): Promise<SalonReminderRunResult> {
  const db = createAdminClient();
  const { data: ids, error } = await db.rpc("list_salon_reminder_reservation_ids");
  if (error) {
    console.error("list_salon_reminder_reservation_ids", error.message);
    return { candidates: 0, sent: 0, failed: 0 };
  }

  const list = (ids ?? []) as string[];
  let sent = 0;
  let failed = 0;

  for (const id of list) {
    try {
      const r = await sendSalonReminderEmail(id);
      if (r.sent) sent += 1;
      else failed += 1;
    } catch (e) {
      failed += 1;
      console.error("salon_reminder_email", id, e instanceof Error ? e.message : e);
    }
  }

  return { candidates: list.length, sent, failed };
}