import { NextResponse } from "next/server";
import { statementPaySchema } from "@/lib/admin/schemas/statements";
import { mapStatementRpcError } from "@/lib/commissions/mapStatementRpcError";
import { adminDbErrorMessage } from "@/lib/api/adminDbError";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { createAdminClient } from "@/lib/supabase/admin";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(request: Request, ctx: Ctx) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;
  const { id } = await ctx.params;

  let body: unknown = {};
  try {
    if (request.headers.get("content-length") !== "0") body = await request.json();
  } catch {
    return NextResponse.json({ error: "Corps invalide" }, { status: 400 });
  }
  const parsed = statementPaySchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides" }, { status: 400 });

  const db = createAdminClient();
  const { error } = await db.rpc("pay_prestataire_statement", {
    p_statement_id: id,
    p_payment_reference: parsed.data.payment_reference ?? "",
  });
  if (error) return NextResponse.json({ error: mapStatementRpcError(error) }, { status: 400 });

  const { data: statement } = await db.from("prestataire_statements").select("*").eq("id", id).maybeSingle();
  if (!statement) return NextResponse.json({ error: adminDbErrorMessage() }, { status: 500 });

  return NextResponse.json({ statement });
}