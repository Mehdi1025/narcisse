import { NextResponse } from "next/server";
import { openingHoursPatchSchema } from "@/lib/admin/schemas/settings";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { loadSalonOpeningHours } from "@/lib/salon/loadSalonSettings";
import { createAdminClient } from "@/lib/supabase/admin";

type HourRow = { dow: number; open_time: string | null; close_time: string | null; closed: boolean };

export async function GET() {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;
  const db = createAdminClient();
  try {
    const hours = await loadSalonOpeningHours(db);
    return NextResponse.json({ hours });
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
  const parsed = openingHoursPatchSchema.safeParse(json);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides" }, { status: 400 });
  const rows = parsed.data.hours as HourRow[];

  const db = createAdminClient();
  try {
    for (const row of rows as HourRow[]) {
      const { error } = await db.from("salon_opening_hours").upsert(row, { onConflict: "dow" });
      if (error) throw new Error(error.message);
    }
    const hours = await loadSalonOpeningHours(db);
    return NextResponse.json({ hours });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Erreur" }, { status: 500 });
  }
}