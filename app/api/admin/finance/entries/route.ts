import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET(request: Request) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const url = new URL(request.url);
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");

  const db = createAdminClient();
  let q = db.from("finance_entries").select("*").order("recorded_at", { ascending: false }).limit(200);
  if (from) q = q.gte("recorded_at", from);
  if (to) q = q.lte("recorded_at", to);
  const { data, error } = await q;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ entries: data ?? [] });
}

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  let json: {
    kind?: string;
    amount_cents?: number;
    payment_method?: string;
    reservation_id?: string | null;
    note?: string;
    recorded_at?: string;
  };
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Corps invalide" }, { status: 400 });
  }

  const kind = json.kind === "ajustement" ? "ajustement" : "salon_encaissement";
  const amount_cents = Math.round(Number(json.amount_cents ?? 0));
  if (!Number.isFinite(amount_cents) || amount_cents === 0) {
    return NextResponse.json({ error: "Montant invalide" }, { status: 400 });
  }

  const db = createAdminClient();
  const { data, error } = await db
    .from("finance_entries")
    .insert({
      kind,
      amount_cents,
      payment_method: (json.payment_method ?? "especes").trim() || "especes",
      reservation_id: json.reservation_id ?? null,
      note: (json.note ?? "").trim(),
      recorded_at: json.recorded_at ? new Date(json.recorded_at).toISOString() : undefined,
    })
    .select()
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ entry: data });
}