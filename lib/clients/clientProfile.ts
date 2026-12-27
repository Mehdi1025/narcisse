import "server-only";
import type { createAdminClient } from "@/lib/supabase/admin";

type Db = ReturnType<typeof createAdminClient>;

export async function loadClientExport(db: Db, clientId: string) {
  const { data: client, error } = await db.from("clients").select("*").eq("id", clientId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!client) return null;

  const email = client.email?.trim().toLowerCase() ?? "";

  const { data: reservations } = await db
    .from("reservations")
    .select("id, start_at, end_at, status, service_id, worker_id, source, note, created_at")
    .eq("client_id", clientId)
    .order("start_at", { ascending: false });

  const { data: orders } = email
    ? await db
        .from("shop_orders")
        .select("id, order_number, status, payment_status, total_cents, paid_at, created_at")
        .eq("customer_email", email)
        .order("created_at", { ascending: false })
    : { data: [] };

  const { data: workshops } = email
    ? await db
        .from("workshop_registrations")
        .select("id, status, paid_at, created_at, workshops(id, title, starts_at, price_cents)")
        .eq("email", email)
        .order("created_at", { ascending: false })
    : { data: [] };

  const res = reservations ?? [];
  const indicators = {
    honored: res.filter((r) => r.status === "terminee").length,
    absences: res.filter((r) => r.status === "absence").length,
    cancellations: res.filter((r) => r.status === "annulee").length,
    lastVisit: res
      .filter((r) => r.status === "terminee")
      .map((r) => r.start_at)
      .sort()
      .at(-1) ?? null,
    spendCents:
      (orders ?? []).reduce((s, o) => s + (o.payment_status === "paid" ? o.total_cents : 0), 0) +
      (workshops ?? []).reduce((s, w) => {
        const ws = w.workshops as { price_cents?: number } | { price_cents?: number }[] | null;
        const price = Array.isArray(ws) ? ws[0]?.price_cents : ws?.price_cents;
        return s + (w.paid_at && price ? price : 0);
      }, 0),
  };

  return { client, reservations: res, shop_orders: orders ?? [], workshop_registrations: workshops ?? [], indicators };
}