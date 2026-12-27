import { NextResponse } from "next/server";
import { reservationAjustementSchema } from "@/lib/admin/schemas/finance";
import { adminDbErrorMessage } from "@/lib/api/adminDbError";
import { requireAdmin } from "@/lib/auth/requireAdmin";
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
  const { data: reservation, error: rErr } = await db.from("reservations").select("id, status").eq("id", id).maybeSingle();
  if (rErr) return NextResponse.json({ error: adminDbErrorMessage() }, { status: 500 });
  if (!reservation) return NextResponse.json({ error: "Rendez-vous introuvable" }, { status: 404 });
  if (reservation.status !== "terminee") {
    return NextResponse.json({ error: "Ajustement réservé aux rendez-vous terminés" }, { status: 400 });
  }

  const { data: entry, error } = await db
    .from("finance_entries")
    .insert({
      kind: "ajustement",
      amount_cents: parsed.data.amount_cents,
      currency: "EUR",
      reservation_id: id,
      payment_method: parsed.data.payment_method ?? "carte",
      note: parsed.data.note.trim(),
    })
    .select()
    .single();
  if (error) return NextResponse.json({ error: adminDbErrorMessage() }, { status: 500 });

  return NextResponse.json({ entry });
}