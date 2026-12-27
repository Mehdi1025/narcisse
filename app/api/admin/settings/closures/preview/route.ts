import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { listReservationsOverlappingClosure } from "@/lib/salon/closureImpact";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET(request: Request) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const url = new URL(request.url);
  const startAt = url.searchParams.get("startAt")?.trim();
  const endAt = url.searchParams.get("endAt")?.trim();
  if (!startAt || !endAt || Number.isNaN(Date.parse(startAt)) || Number.isNaN(Date.parse(endAt))) {
    return NextResponse.json({ error: "startAt et endAt requis (ISO)" }, { status: 400 });
  }
  if (new Date(endAt).getTime() <= new Date(startAt).getTime()) {
    return NextResponse.json({ error: "Fin après le début" }, { status: 400 });
  }

  try {
    const db = createAdminClient();
    const reservations = await listReservationsOverlappingClosure(db, new Date(startAt).toISOString(), new Date(endAt).toISOString());
    return NextResponse.json({ reservations });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Erreur" }, { status: 500 });
  }
}