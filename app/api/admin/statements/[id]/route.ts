import { NextResponse } from "next/server";
import { adminDbErrorMessage } from "@/lib/api/adminDbError";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { createAdminClient } from "@/lib/supabase/admin";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_request: Request, ctx: Ctx) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;
  const { id } = await ctx.params;

  const db = createAdminClient();
  const { data: statement, error } = await db.from("prestataire_statements").select("*").eq("id", id).maybeSingle();
  if (error) return NextResponse.json({ error: adminDbErrorMessage() }, { status: 500 });
  if (!statement) return NextResponse.json({ error: "Relevé introuvable" }, { status: 404 });

  const { data: lines, error: lErr } = await db
    .from("prestataire_statement_lines")
    .select("*")
    .eq("statement_id", id)
    .order("performed_at", { ascending: true });
  if (lErr) return NextResponse.json({ error: adminDbErrorMessage() }, { status: 500 });

  return NextResponse.json({ statement, lines: lines ?? [] });
}