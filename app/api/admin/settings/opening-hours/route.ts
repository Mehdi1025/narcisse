import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { loadSalonOpeningHours } from "@/lib/salon/loadSalonSettings";
import { createAdminClient } from "@/lib/supabase/admin";

type HourRow = { dow: number; open_time: string | null; close_time: string | null; closed: boolean };

function parseRow(raw: unknown): HourRow | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const dow = Number(o.dow);
  if (!Number.isInteger(dow) || dow < 0 || dow > 6) return null;
  const closed = Boolean(o.closed);
  const open_time = typeof o.open_time === "string" ? o.open_time : null;
  const close_time = typeof o.close_time === "string" ? o.close_time : null;
  if (!closed && (!open_time || !close_time)) return null;
  return { dow, open_time: closed ? null : open_time, close_time: closed ? null : close_time, closed };
}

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

  let json: { hours?: unknown };
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Corps invalide" }, { status: 400 });
  }
  if (!Array.isArray(json.hours) || json.hours.length !== 7) {
    return NextResponse.json({ error: "hours : tableau de 7 jours (dow 0–6)" }, { status: 400 });
  }

  const rows = json.hours.map(parseRow);
  if (rows.some((r) => !r)) {
    return NextResponse.json({ error: "Ligne horaire invalide" }, { status: 400 });
  }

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