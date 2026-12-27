import { NextResponse } from "next/server";
import { financeAdjustmentSchema } from "@/lib/admin/schemas/finance";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Corps invalide" }, { status: 400 });
  }

  const parsed = financeAdjustmentSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Données invalides" }, { status: 400 });
  }

  const db = createAdminClient();
  const payload = {
    kind: "ajustement" as const,
    amount_cents: parsed.data.amount_cents,
    currency: "EUR",
    reservation_id: null,
    payment_method: parsed.data.payment_method,
    note: (parsed.data.note ?? "").trim(),
    ...(parsed.data.recorded_at ? { recorded_at: parsed.data.recorded_at } : {}),
  };

  const { data, error } = await db.from("finance_entries").insert(payload).select().single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ entry: data });
}