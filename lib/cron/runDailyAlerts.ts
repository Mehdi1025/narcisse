import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

type Db = SupabaseClient<Database>;

function parisToday(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Paris" });
}

function daysBetween(fromIso: string, toIso: string): number {
  const a = new Date(fromIso + "T12:00:00Z").getTime();
  const b = new Date(toIso + "T12:00:00Z").getTime();
  return Math.round((b - a) / 86_400_000);
}

async function sendOnce(db: Db, alertKey: string, bodies: { admin?: string; workerId?: string; workerBody?: string }) {
  const { data: existing } = await db.from("cron_alert_sent").select("alert_key").eq("alert_key", alertKey).maybeSingle();
  if (existing) return false;

  if (bodies.admin) {
    await db.from("notifications").insert({ recipient: "admin", body: bodies.admin, read: false });
  }
  if (bodies.workerId && bodies.workerBody) {
    await db.from("notifications").insert({
      recipient: "employee",
      recipient_worker_id: bodies.workerId,
      body: bodies.workerBody,
      read: false,
    });
  }

  await db.from("cron_alert_sent").insert({ alert_key: alertKey });
  return true;
}

export async function runDocumentExpiryAlerts(db: Db): Promise<number> {
  const today = parisToday();
  const { data: docs } = await db
    .from("prestataire_documents")
    .select("id, worker_id, doc_type, label, expires_at")
    .not("expires_at", "is", null)
    .not("file_path", "is", null);

  let sent = 0;
  for (const d of docs ?? []) {
    const exp = d.expires_at as string;
    const delta = daysBetween(today, exp);
    for (const threshold of [30, 7, 0]) {
      if (delta !== threshold) continue;
      const label = d.label || d.doc_type;
      const ok = await sendOnce(db, `doc:${d.id}:${threshold}`, {
        admin: `Document « ${label} » expire ${threshold === 0 ? "aujourd'hui" : `dans ${threshold} j`}.`,
        workerId: d.worker_id,
        workerBody: `Votre document « ${label} » expire ${threshold === 0 ? "aujourd'hui" : `dans ${threshold} j`}.`,
      });
      if (ok) sent++;
    }
  }
  return sent;
}

export async function runObligationReminders(db: Db): Promise<number> {
  const today = parisToday();
  const { data: items } = await db
    .from("obligations")
    .select("id, label, due_date, remind_days_before")
    .is("done_at", null);

  let sent = 0;
  for (const o of items ?? []) {
    const due = o.due_date as string;
    const delta = daysBetween(today, due);
    if (delta === o.remind_days_before) {
      if (await sendOnce(db, `obligation:${o.id}:before`, { admin: `Échéance « ${o.label} » dans ${delta} j.` })) sent++;
    }
    if (delta === 0) {
      if (await sendOnce(db, `obligation:${o.id}:day`, { admin: `Échéance « ${o.label} » aujourd'hui.` })) sent++;
    }
  }
  return sent;
}