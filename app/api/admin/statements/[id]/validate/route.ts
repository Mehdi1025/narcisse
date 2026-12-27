import { NextResponse } from "next/server";
import { mapStatementRpcError } from "@/lib/commissions/mapStatementRpcError";
import { adminDbErrorMessage } from "@/lib/api/adminDbError";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { createAdminClient } from "@/lib/supabase/admin";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(_request: Request, ctx: Ctx) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;
  const { id } = await ctx.params;

  const db = createAdminClient();
  const { error } = await db.rpc("validate_prestataire_statement", { p_statement_id: id });
  if (error) return NextResponse.json({ error: mapStatementRpcError(error) }, { status: 400 });

  const { data: statement } = await db.from("prestataire_statements").select("*").eq("id", id).maybeSingle();
  if (!statement) return NextResponse.json({ error: adminDbErrorMessage() }, { status: 500 });

  return NextResponse.json({ statement });
}