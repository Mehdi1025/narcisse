import { NextResponse } from "next/server";
import { statementMonthSchema } from "@/lib/admin/schemas/statements";
import { adminDbErrorMessage } from "@/lib/api/adminDbError";
import { loadPilotageSnapshot } from "@/lib/pilotage/loadPilotageData";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { createAdminClient } from "@/lib/supabase/admin";

function jsonInt(val: unknown, fallback: number): number {
  if (val == null) return fallback;
  if (typeof val === "number" && Number.isFinite(val)) return val;
  return fallback;
}

function jsonStr(val: unknown, fallback: string): string {
  if (val == null) return fallback;
  if (typeof val === "string") return val.replace(/^"|"$/g, "");
  return String(val).replace(/^"|"$/g, "") || fallback;
}

async function loadSettings(db: ReturnType<typeof createAdminClient>) {
  const keys = ["treasury_balance_cents", "treasury_balance_date", "treasury_alert_cents", "commission_payment_day"];
  const { data, error } = await db.from("shop_settings").select("key, value").in("key", keys);
  if (error) throw error;
  const map = new Map((data ?? []).map((r) => [r.key, r.value]));
  return {
    treasury_balance_cents: jsonInt(map.get("treasury_balance_cents"), 0),
    treasury_balance_date: jsonStr(map.get("treasury_balance_date"), new Date().toISOString().slice(0, 10)),
    treasury_alert_cents: jsonInt(map.get("treasury_alert_cents"), 0),
    commission_payment_day: jsonInt(map.get("commission_payment_day"), 5),
  };
}

export async function GET(request: Request) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const month = statementMonthSchema.safeParse(new URL(request.url).searchParams.get("month") ?? "");
  if (!month.success) return NextResponse.json({ error: "Mois invalide" }, { status: 400 });

  try {
    const db = createAdminClient();
    const settings = await loadSettings(db);
    const { snapshot, obligations } = await loadPilotageSnapshot(month.data, settings);
    return NextResponse.json({ ...snapshot, obligations });
  } catch {
    return NextResponse.json({ error: adminDbErrorMessage() }, { status: 500 });
  }
}