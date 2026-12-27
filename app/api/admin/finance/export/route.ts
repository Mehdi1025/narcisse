import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { createAdminClient } from "@/lib/supabase/admin";

function esc(v: string): string {
  return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

export async function GET(request: Request) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const url = new URL(request.url);
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");

  const db = createAdminClient();
  let q = db.from("finance_entries").select("*").order("recorded_at", { ascending: true });
  if (from) q = q.gte("recorded_at", from);
  if (to) q = q.lte("recorded_at", to);
  const { data, error } = await q;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const header = "date,kind,montant_eur,moyen,reservation_id,note";
  const lines = (data ?? []).map((e) =>
  [
      esc(e.recorded_at),
      esc(e.kind),
      (e.amount_cents / 100).toFixed(2),
      esc(e.payment_method),
      esc(e.reservation_id ?? ""),
      esc(e.note ?? ""),
    ].join(","),
  );
  const body = `\uFEFF${header}\n${lines.join("\n")}`;
  return new NextResponse(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="finances-salon.csv"',
    },
  });
}