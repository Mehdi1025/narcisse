import "server-only";
import { sendTransactionalEmail } from "@/lib/email/send";
import { buildWorkshopReminderEmail } from "@/lib/email/templates/workshopReminder";
import { createAdminClient } from "@/lib/supabase/admin";

type RegRow = {
  id: string;
  full_name: string;
  email: string;
  status: string;
  reminder_email_sent_at: string | null;
  workshops: {
    title: string;
    starts_at: string;
    ends_at: string;
    location: string;
  } | null;
};

/** Rappel J-1 pour inscription confirmée. Idempotent via reminder_email_sent_at. */
export async function sendWorkshopReminderEmail(registrationId: string): Promise<{ sent: boolean }> {
  const db = createAdminClient();
  const { data, error } = await db
    .from("workshop_registrations")
    .select(
      "id, full_name, email, status, reminder_email_sent_at, workshops(title, starts_at, ends_at, location)",
    )
    .eq("id", registrationId)
    .maybeSingle();

  const row = data as RegRow | null;
  if (error || !row?.workshops) return { sent: false };
  if (row.status !== "registered") return { sent: false };
  if (row.reminder_email_sent_at) return { sent: false };

  const { subject, html, text } = buildWorkshopReminderEmail({
    full_name: row.full_name,
    workshop: row.workshops,
  });

  const result = await sendTransactionalEmail({ to: row.email, subject, html, text });
  if (!result.sent) return { sent: false };

  await db
    .from("workshop_registrations")
    .update({ reminder_email_sent_at: new Date().toISOString() })
    .eq("id", registrationId);

  return { sent: true };
}