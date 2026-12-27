import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { aggregateFinance, loadFinanceRows, unfinishedSalonWithoutPayment } from "@/lib/finance/summary";
import { createAdminClient } from "@/lib/supabase/admin";

function defaultRange() {
  const to = new Date();
  const from = new Date(to);
  from.setDate(from.getDate() - 30);
  from.setHours(0, 0, 0, 0);
  return { from: from.toISOString(), to: to.toISOString() };
}

export async function GET(request: Request) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const url = new URL(request.url);
  const from = url.searchParams.get("from") ?? defaultRange().from;
  const to = url.searchParams.get("to") ?? defaultRange().to;

  try {
    const db = createAdminClient();
    const rows = await loadFinanceRows(db, from, to);
    const current = aggregateFinance(rows);

    const prevTo = new Date(from);
    const prevFrom = new Date(from);
    const span = new Date(to).getTime() - new Date(from).getTime();
    prevFrom.setTime(prevFrom.getTime() - span);
    prevTo.setTime(new Date(from).getTime() - 1);
    const prevRows = await loadFinanceRows(db, prevFrom.toISOString(), prevTo.toISOString());
    const previous = aggregateFinance(prevRows);

    const missingPayments = await unfinishedSalonWithoutPayment(db, from, to);

    return NextResponse.json({ from, to, current, previous, rows, missingPayments });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Erreur" }, { status: 500 });
  }
}