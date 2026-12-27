import "server-only";
import { sendTransactionalEmail } from "@/lib/email/send";
import { buildSalonConfirmationEmail } from "@/lib/email/templates/salonConfirmation";
import { createAdminClient } from "@/lib/supabase/admin";

export async function sendSalonConfirmationEmail(
  reservationId: string,
  opts?: { force?: boolean; managementToken?: string | null },
): Promise<{ sent: boolean }> {
  const db = createAdminClient();
  const { data: res, error } = await db.from("reservations").select("*").eq("id", reservationId).maybeSingle();
  if (error || !res) return { sent: false };
  if (res.confirmation_email_sent_at && !opts?.force) return { sent: false };
  if (opts?.force) {
    await db.from("reservations").update({ confirmation_email_sent_at: null }).eq("id", reservationId);
  }

  const [{ data: client }, { data: service }, { data: worker }] = await Promise.all([
    db.from("clients").select("name, email").eq("id", res.client_id).maybeSingle(),
    db.from("services").select("name").eq("id", res.service_id).maybeSingle(),
    res.worker_id ? db.from("workers").select("name").eq("id", res.worker_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);

  const email = client?.email?.trim();
  if (!email || !client || !service) return { sent: false };

  const { subject, html, text } = buildSalonConfirmationEmail({
    full_name: client.name,
    service_name: service.name,
    starts_at: res.start_at,
    ends_at: res.end_at,
    worker_name: worker?.name ?? null,
    status: res.status,
    management_token: opts?.managementToken ?? null,
  });

  const result = await sendTransactionalEmail({ to: email, subject, html, text });
  if (!result.sent) return { sent: false };

  await db
    .from("reservations")
    .update({ confirmation_email_sent_at: new Date().toISOString() })
    .eq("id", reservationId);

  return { sent: true };
}