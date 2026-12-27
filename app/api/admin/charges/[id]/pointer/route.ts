import { NextResponse } from "next/server";
import { pointerChargeSchema } from "@/lib/admin/schemas/expenses";
import { adminDbErrorMessage } from "@/lib/api/adminDbError";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { mapChargeRpcError } from "@/lib/expenses/mapChargeError";
import { createAdminClient } from "@/lib/supabase/admin";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(request: Request, ctx: Ctx) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;
  const { id } = await ctx.params;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Corps invalide" }, { status: 400 });
  }
  const parsed = pointerChargeSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides" }, { status: 400 });

  const db = createAdminClient();
  const { data, error } = await db.rpc("pointer_recurring_charge", {
    p_charge_id: id,
    p_month: parsed.data.month,
  });
  if (error) return NextResponse.json({ error: mapChargeRpcError(error) }, { status: 400 });

  const { data: expense } = await db.from("expenses").select("*").eq("id", data).maybeSingle();
  return NextResponse.json({ expenseId: data, expense });
}