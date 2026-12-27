import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { listReservationsOverlappingClosure, reassignBeforeClosure } from "@/lib/salon/closureImpact";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET() {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;
  const db = createAdminClient();
  const now = new Date().toISOString();
  const { data, error } = await db
    .from("salon_closures")
    .select("id, start_at, end_at, reason, created_at")
    .gte("end_at", now)
    .order("start_at");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ closures: data ?? [] });
}

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  let json: { startAt?: string; endAt?: string; reason?: string; reassign?: boolean };
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Corps invalide" }, { status: 400 });
  }

  const startAt = json.startAt?.trim();
  const endAt = json.endAt?.trim();
  const reason = (json.reason ?? "").trim();
  if (!startAt || !endAt) return NextResponse.json({ error: "startAt et endAt requis" }, { status: 400 });
  const startIso = new Date(startAt).toISOString();
  const endIso = new Date(endAt).toISOString();
  if (new Date(endIso).getTime() <= new Date(startIso).getTime()) {
    return NextResponse.json({ error: "Fin après le début" }, { status: 400 });
  }

  const db = createAdminClient();
  try {
    const impacted = await listReservationsOverlappingClosure(db, startIso, endIso);
    let reassignResult: { reassigned: string[]; toAssign: string[] } | undefined;
    if (json.reassign && impacted.length > 0) {
      reassignResult = await reassignBeforeClosure(db, impacted);
    }

    const { data, error } = await db
      .from("salon_closures")
      .insert({ start_at: startIso, end_at: endIso, reason })
      .select("id, start_at, end_at, reason, created_at")
      .single();
    if (error) throw new Error(error.message);

    return NextResponse.json({ closure: data, impacted: impacted.length, reassign: reassignResult });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Erreur" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const url = new URL(request.url);
  const id = url.searchParams.get("id")?.trim();
  if (!id) return NextResponse.json({ error: "id requis" }, { status: 400 });

  const db = createAdminClient();
  const { error } = await db.from("salon_closures").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}