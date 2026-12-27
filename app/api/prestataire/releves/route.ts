import { NextResponse } from "next/server";
import { adminDbErrorMessage } from "@/lib/api/adminDbError";
import { requirePrestataire } from "@/lib/auth/requirePrestataire";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET() {
  const auth = await requirePrestataire();
  if ("error" in auth) return auth.error;

  const db = createAdminClient();
  const { data, error } = await db
    .from("prestataire_statements")
    .select("id, period_month, status, total_base_cents, total_commission_cents, validated_at, paid_at")
    .eq("worker_id", auth.workerId)
    .in("status", ["valide", "paye"])
    .order("period_month", { ascending: false });
  if (error) return NextResponse.json({ error: adminDbErrorMessage() }, { status: 500 });

  return NextResponse.json({ releves: data ?? [] });
}