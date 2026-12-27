import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { loadSalonCancelMinHours, loadSalonReservationPolicy } from "@/lib/salon/loadSalonSettings";
import { createAdminClient } from "@/lib/supabase/admin";

async function upsertIntSetting(db: ReturnType<typeof createAdminClient>, key: string, value: number) {
  const { error } = await db.from("shop_settings").upsert({ key, value }, { onConflict: "key" });
  if (error) throw new Error(error.message);
}

export async function GET() {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;
  const db = createAdminClient();
  try {
    const [policy, cancelMinHours] = await Promise.all([loadSalonReservationPolicy(db), loadSalonCancelMinHours(db)]);
    return NextResponse.json({ ...policy, cancelMinHours });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Erreur" }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  let json: Record<string, unknown>;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Corps invalide" }, { status: 400 });
  }

  const db = createAdminClient();
  try {
    if ("minLeadMinutes" in json) {
      const n = Number(json.minLeadMinutes);
      if (!Number.isFinite(n) || n < 0 || n > 24 * 60) {
        return NextResponse.json({ error: "minLeadMinutes invalide" }, { status: 400 });
      }
      await upsertIntSetting(db, "salon_min_lead_minutes", Math.round(n));
    }
    if ("horizonDays" in json) {
      const n = Number(json.horizonDays);
      if (!Number.isFinite(n) || n < 1 || n > 365) {
        return NextResponse.json({ error: "horizonDays invalide" }, { status: 400 });
      }
      await upsertIntSetting(db, "salon_horizon_days", Math.round(n));
    }
    if ("cancelMinHours" in json) {
      const n = Number(json.cancelMinHours);
      if (!Number.isFinite(n) || n < 0 || n > 168) {
        return NextResponse.json({ error: "cancelMinHours invalide" }, { status: 400 });
      }
      await upsertIntSetting(db, "salon_cancel_min_hours", Math.round(n));
    }
    const [policy, cancelMinHours] = await Promise.all([loadSalonReservationPolicy(db), loadSalonCancelMinHours(db)]);
    return NextResponse.json({ ...policy, cancelMinHours });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Erreur" }, { status: 500 });
  }
}