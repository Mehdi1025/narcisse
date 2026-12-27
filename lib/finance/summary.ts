import "server-only";
import type { createAdminClient } from "@/lib/supabase/admin";

type Db = ReturnType<typeof createAdminClient>;

export type FinanceRow = {
  channel: string;
  pole: string;
  kind: string;
  amount_cents: number;
  payment_method: string;
  recorded_at: string;
  ref_id: string | null;
  ref_type: string;
  label: string;
};

export async function loadFinanceRows(db: Db, from: string, to: string): Promise<FinanceRow[]> {
  const { data, error } = await db
    .from("finance_entries_all")
    .select("channel, pole, kind, amount_cents, payment_method, recorded_at, ref_id, ref_type, label")
    .gte("recorded_at", from)
    .lte("recorded_at", to)
    .order("recorded_at", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as FinanceRow[];
}

export function aggregateFinance(rows: FinanceRow[]) {
  const byPole = new Map<string, number>();
  const byMethod = new Map<string, number>();
  let total = 0;
  for (const r of rows) {
    total += r.amount_cents;
    byPole.set(r.pole, (byPole.get(r.pole) ?? 0) + r.amount_cents);
    byMethod.set(r.payment_method, (byMethod.get(r.payment_method) ?? 0) + r.amount_cents);
  }
  return { total, byPole: Object.fromEntries(byPole), byMethod: Object.fromEntries(byMethod) };
}

export async function unfinishedSalonWithoutPayment(db: Db, from: string, to: string) {
  const { data, error } = await db
    .from("reservations")
    .select("id, start_at, end_at, service_id, worker_id, status")
    .eq("status", "terminee")
    .gte("end_at", from)
    .lte("end_at", to);
  if (error) throw new Error(error.message);
  const ids = (data ?? []).map((r) => r.id);
  if (ids.length === 0) return [];
  const { data: paid } = await db.from("finance_entries").select("reservation_id").in("reservation_id", ids).eq("kind", "salon_encaissement");
  const paidSet = new Set((paid ?? []).map((p) => p.reservation_id));
  return (data ?? []).filter((r) => !paidSet.has(r.id));
}