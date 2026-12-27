import { NextResponse } from "next/server";
import { statementMonthSchema } from "@/lib/admin/schemas/statements";
import { adminDbErrorMessage } from "@/lib/api/adminDbError";
import { computeBreakEven } from "@/lib/pilotage/breakEven";
import { monthlyEquivalentFixed } from "@/lib/pilotage/monthlyFixedCharges";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { createAdminClient } from "@/lib/supabase/admin";

function monthBounds(ym: string) {
  const [y, m] = ym.split("-").map(Number);
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  return { from: `${ym}-01`, toExclusive: `${next}-01` };
}

export async function GET(request: Request) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const month = statementMonthSchema.safeParse(new URL(request.url).searchParams.get("month") ?? "");
  if (!month.success) return NextResponse.json({ error: "Mois invalide" }, { status: 400 });

  const { from, toExclusive } = monthBounds(month.data);
  const db = createAdminClient();

  const { data: charges } = await db.from("recurring_charges").select("amount_cents, frequency, start_date, end_date, active");
  const fixedMonthly = monthlyEquivalentFixed(
  (charges ?? []).map((c) => ({
    amount_cents: c.amount_cents,
    frequency: c.frequency as "mensuelle" | "trimestrielle" | "annuelle",
    start_date: c.start_date,
    end_date: c.end_date,
    active: c.active,
  })),
  );

  const { data: salonRows } = await db
    .from("finance_entries_all")
    .select("amount_cents, recorded_at")
    .eq("channel", "salon")
    .gte("recorded_at", `${from}T00:00:00Z`)
    .lt("recorded_at", `${toExclusive}T00:00:00Z`);

  const revenueCents = (salonRows ?? []).reduce((s, r) => s + r.amount_cents, 0);
  const encaissementCount = salonRows?.length ?? 0;

  const { data: expenses } = await db
    .from("expenses")
    .select("amount_cents, category")
    .gte("spent_on", from)
    .lt("spent_on", toExclusive);

  const variableFromExpenses = (expenses ?? [])
    .filter((e) => e.category === "commissions_prestataires" || e.category === "produits_fournitures")
    .reduce((s, e) => s + e.amount_cents, 0);

  const breakEven = computeBreakEven({
    fixedChargesCents: fixedMonthly,
    revenueCents,
    variableCostsCents: variableFromExpenses,
    encaissementCount,
  });

  const { data: obligations } = await db
    .from("obligations")
    .select("id, label, due_date, category")
    .is("done_at", null)
    .order("due_date", { ascending: true })
    .limit(8);

  const settings = await db.from("shop_settings").select("key, value").in("key", ["treasury_balance_cents", "treasury_alert_cents"]);

  return NextResponse.json({
    month: month.data,
    breakEven,
    fixedChargesMonthlyCents: fixedMonthly,
    revenueCents,
    obligations: obligations ?? [],
    treasury_alert_cents: 0,
  });
}