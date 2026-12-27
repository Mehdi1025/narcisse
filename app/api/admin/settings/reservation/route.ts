import { NextResponse } from "next/server";
import { reservationSettingsPatchSchema } from "@/lib/admin/schemas/settings";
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

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Corps invalide" }, { status: 400 });
  }
  const parsed = reservationSettingsPatchSchema.safeParse(json);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides" }, { status: 400 });

  const db = createAdminClient();
  try {
    if (parsed.data.minLeadMinutes != null) {
      await upsertIntSetting(db, "salon_min_lead_minutes", parsed.data.minLeadMinutes);
    }
    if (parsed.data.horizonDays != null) {
      await upsertIntSetting(db, "salon_horizon_days", parsed.data.horizonDays);
    }
    if (parsed.data.cancelMinHours != null) {
      await upsertIntSetting(db, "salon_cancel_min_hours", parsed.data.cancelMinHours);
    }
    const [policy, cancelMinHours] = await Promise.all([loadSalonReservationPolicy(db), loadSalonCancelMinHours(db)]);
    return NextResponse.json({ ...policy, cancelMinHours });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Erreur" }, { status: 500 });
  }
}