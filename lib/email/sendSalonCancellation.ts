import "server-only";
import { sendTransactionalEmail } from "@/lib/email/send";
import { buildSalonCancellationEmail } from "@/lib/email/templates/salonCancellation";
import { createAdminClient } from "@/lib/supabase/admin";

export async function sendSalonCancellationEmail(reservationId: string): Promise<{ sent: boolean }> {
  const db = createAdminClient();
  const { data: res } = await db.from("reservations").select("*").eq("id", reservationId).maybeSingle();
  if (!res || res.cancellation_email_sent_at) return { sent: false };
  if (res.status !== "annulee") return { sent: false };

  const [{ data: client }, { data: service }] = await Promise.all([
    db.from("clients").select("name, email").eq("id", res.client_id).maybeSingle(),
    db.from("services").select("name").eq("id", res.service_id).maybeSingle(),
  ]);

  const email = client?.email?.trim();
  if (!email || !client || !service) return { sent: false };

  const { subject, html, text } = buildSalonCancellationEmail({
    full_name: client.name,
    service_name: service.name,
    starts_at: res.start_at,
  });

  const result = await sendTransactionalEmail({ to: email, subject, html, text });
  if (!result.sent) return { sent: false };

  await db
    .from("reservations")
    .update({ cancellation_email_sent_at: new Date().toISOString() })
    .eq("id", reservationId);

  return { sent: true };
}