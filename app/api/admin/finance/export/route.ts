import { NextResponse } from "next/server";
import { financeRangeQuerySchema } from "@/lib/admin/schemas/finance";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { csvCell, formatEuroCsv, formatParisDateTime } from "@/lib/finance/parisCsv";
import { loadFinanceRows } from "@/lib/finance/summary";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET(request: Request) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const url = new URL(request.url);
  const range = financeRangeQuerySchema.safeParse({
    from: url.searchParams.get("from"),
    to: url.searchParams.get("to"),
  });
  if (!range.success) return NextResponse.json({ error: "from et to requis (ISO)" }, { status: 400 });
  const { from, to } = range.data;

  try {
    const db = createAdminClient();
    const rows = await loadFinanceRows(db, from, to);
    const header = "date_heure_paris;canal;pole;type;montant_eur;moyen;reference;libelle";
    const lines = rows.map((r) =>
      [
        csvCell(formatParisDateTime(r.recorded_at)),
        csvCell(r.channel),
        csvCell(r.pole),
        csvCell(r.kind),
        formatEuroCsv(r.amount_cents),
        csvCell(r.payment_method),
        csvCell(r.ref_id ?? ""),
        csvCell(r.label ?? ""),
      ].join(";"),
    );
    const body = `\uFEFF${header}\n${lines.join("\n")}`;
    return new NextResponse(body, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="finances-narcisse.csv"',
      },
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Erreur" }, { status: 500 });
  }
}