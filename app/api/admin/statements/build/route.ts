import { NextResponse } from "next/server";
import { statementBuildSchema } from "@/lib/admin/schemas/statements";
import { mapStatementRpcError } from "@/lib/commissions/mapStatementRpcError";
import { periodMonthFromQuery } from "@/lib/commissions/periodMonth";
import { adminDbErrorMessage } from "@/lib/api/adminDbError";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Corps invalide" }, { status: 400 });
  }
  const parsed = statementBuildSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides" }, { status: 400 });

  const db = createAdminClient();
  const period = periodMonthFromQuery(parsed.data.month);
  const { data: statementId, error } = await db.rpc("build_prestataire_statement", {
    p_worker_id: parsed.data.worker_id,
    p_period_month: period,
  });
  if (error) return NextResponse.json({ error: mapStatementRpcError(error) }, { status: 400 });

  const { data: statement, error: loadErr } = await db
    .from("prestataire_statements")
    .select("*")
    .eq("id", statementId)
    .maybeSingle();
  if (loadErr) return NextResponse.json({ error: adminDbErrorMessage() }, { status: 500 });

  return NextResponse.json({ statementId, statement });
}