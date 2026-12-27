import { NextResponse } from "next/server";
import { statementMonthSchema } from "@/lib/admin/schemas/statements";
import { periodMonthFromQuery } from "@/lib/commissions/periodMonth";
import { adminDbErrorMessage } from "@/lib/api/adminDbError";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET(request: Request) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const month = statementMonthSchema.safeParse(new URL(request.url).searchParams.get("month") ?? "");
  if (!month.success) return NextResponse.json({ error: "Mois invalide (YYYY-MM)" }, { status: 400 });

  const period = periodMonthFromQuery(month.data);
  const db = createAdminClient();

  const { data: workers, error: wErr } = await db
    .from("workers")
    .select("id, name, commission_rate, active")
    .order("first_name");
  if (wErr) return NextResponse.json({ error: adminDbErrorMessage() }, { status: 500 });

  const { data: statements, error: sErr } = await db
    .from("prestataire_statements")
    .select("*")
    .eq("period_month", period);
  if (sErr) return NextResponse.json({ error: adminDbErrorMessage() }, { status: 500 });

  const byWorker = new Map((statements ?? []).map((s) => [s.worker_id, s]));

  const rows = (workers ?? [])
    .filter((w) => w.active || byWorker.has(w.id))
    .map((w) => ({
      worker_id: w.id,
      worker_name: w.name,
      commission_rate: w.commission_rate,
      statement: byWorker.get(w.id) ?? null,
    }));

  return NextResponse.json({ month: month.data, period_month: period, rows });
}