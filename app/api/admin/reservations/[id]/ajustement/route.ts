import { NextResponse } from "next/server";
import { reservationAjustementSchema } from "@/lib/admin/schemas/finance";
import { adminDbErrorMessage } from "@/lib/api/adminDbError";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { mapFinanceRpcError } from "@/lib/finance/mapFinanceRpcError";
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
  const parsed = reservationAjustementSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides" }, { status: 400 });

  const db = createAdminClient();
  const { data: entryId, error } = await db.rpc("apply_reservation_ajustement", {
    p_reservation_id: id,
    p_amount_cents: parsed.data.amount_cents,
    p_payment_method: parsed.data.payment_method ?? "carte",
    p_note: parsed.data.note.trim(),
  });
  if (error) return NextResponse.json({ error: mapFinanceRpcError(error) }, { status: 400 });

  const { data: entry } = await db.from("finance_entries").select("*").eq("id", entryId).maybeSingle();
  if (!entry) return NextResponse.json({ error: adminDbErrorMessage() }, { status: 500 });

  return NextResponse.json({ entry });
}