import "server-only";
import { sendTransactionalEmail } from "@/lib/email/send";
import { buildWorkshopConfirmationEmail } from "@/lib/email/templates/workshopConfirmation";
import { createAdminClient } from "@/lib/supabase/admin";

type RegRow = {
  id: string;
  full_name: string;
  email: string;
  status: string;
  waitlist_position: number | null;
  paid_at: string | null;
  confirmation_email_sent_at: string | null;
  workshops: {
    title: string;
    starts_at: string;
    ends_at: string;
    location: string;
    price_cents: number;
  } | null;
};

/** E-mail après inscription confirmée (gratuite ou payée). Idempotent via confirmation_email_sent_at. */
export async function sendWorkshopConfirmationEmail(
  registrationId: string,
  opts?: { force?: boolean },
): Promise<{ sent: boolean }> {
  const db = createAdminClient();
  const { data, error } = await db
    .from("workshop_registrations")
    .select(
      "id, full_name, email, status, waitlist_position, paid_at, confirmation_email_sent_at, workshops(title, starts_at, ends_at, location, price_cents)",
    )
    .eq("id", registrationId)
    .maybeSingle();

  const row = data as RegRow | null;
  if (error || !row?.workshops) return { sent: false };
  if (row.status !== "registered" && row.status !== "waitlist") return { sent: false };
  if (row.confirmation_email_sent_at && !opts?.force) return { sent: false };

  const { subject, html, text } = buildWorkshopConfirmationEmail({
    full_name: row.full_name,
    email: row.email,
    status: row.status,
    waitlist_position: row.waitlist_position,
    paid_at: row.paid_at,
    workshop: row.workshops,
  });

  const result = await sendTransactionalEmail({ to: row.email, subject, html, text });
  if (!result.sent) return { sent: false };

  await db
    .from("workshop_registrations")
    .update({ confirmation_email_sent_at: new Date().toISOString() })
    .eq("id", registrationId);

  return { sent: true };
}

export async function maybeSendWorkshopConfirmationAfterRegister(registrationId: string | undefined): Promise<void> {
  if (!registrationId) return;
  try {
    await sendWorkshopConfirmationEmail(registrationId);
  } catch (e) {
    console.error("workshop_confirmation_email", e instanceof Error ? e.message : e);
  }
}