import { NextResponse } from "next/server";
import { adminDbErrorMessage } from "@/lib/api/adminDbError";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { createAdminClient } from "@/lib/supabase/admin";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(_request: Request, ctx: Ctx) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;
  const { id } = await ctx.params;

  const db = createAdminClient();
  const { data: nextId, error } = await db.rpc("complete_obligation", { p_obligation_id: id });
  if (error) return NextResponse.json({ error: adminDbErrorMessage() }, { status: 400 });

  return NextResponse.json({ nextObligationId: nextId });
}