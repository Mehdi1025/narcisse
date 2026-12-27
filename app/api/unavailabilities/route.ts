import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { requireEmployee } from "@/lib/auth/requireEmployee";
import { createAdminClient } from "@/lib/supabase/admin";
import type { UnavailabilityStatus } from "@/lib/supabase/database.types";

const MAX_DAYS = 60;

function parseUnavailabilityStatus(raw: string | null | undefined): UnavailabilityStatus | undefined {
  if (!raw) return undefined;
  if (raw === "en_attente" || raw === "validee" || raw === "refusee") return raw;
  return undefined;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const status = parseUnavailabilityStatus(url.searchParams.get("status")?.trim());

  const admin = await requireAdmin();
  if (!("error" in admin)) {
    const db = createAdminClient();
    let q = db.from("unavailabilities").select("*").order("start_at", { ascending: false });
    if (status) q = q.eq("status", status);
    const { data, error } = await q;
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ unavailabilities: data ?? [] });
  }

  const emp = await requireEmployee();
  if ("error" in emp) return emp.error;

  let q = emp.supabase.from("unavailabilities").select("*").eq("worker_id", emp.workerId).order("start_at", { ascending: false });
  if (status) q = q.eq("status", status);
  const { data, error } = await q;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ unavailabilities: data ?? [] });
}

export async function POST(request: Request) {
  const emp = await requireEmployee();
  if ("error" in emp) return emp.error;

  let json: { start?: string; end?: string; start_at?: string; end_at?: string; reason?: string };
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Corps invalide" }, { status: 400 });
  }

  const start = (json.start_at ?? json.start)?.trim();
  const end = (json.end_at ?? json.end)?.trim();
  const reason = json.reason?.trim() ?? "";
  if (!start || !end || Number.isNaN(Date.parse(start)) || Number.isNaN(Date.parse(end))) {
    return NextResponse.json({ error: "Dates invalides" }, { status: 400 });
  }
  const t0 = new Date(start).getTime();
  const t1 = new Date(end).getTime();
  if (t1 <= t0) return NextResponse.json({ error: "La fin doit être après le début" }, { status: 400 });
  if (t0 < Date.now()) return NextResponse.json({ error: "Impossible de déclarer une absence passée" }, { status: 400 });
  if (t1 - t0 > MAX_DAYS * 86400_000) {
    return NextResponse.json({ error: `Durée maximale : ${MAX_DAYS} jours` }, { status: 400 });
  }

  const { data, error } = await emp.supabase
    .from("unavailabilities")
    .insert({
      worker_id: emp.workerId,
      start_at: new Date(start).toISOString(),
      end_at: new Date(end).toISOString(),
      reason,
      status: "en_attente",
    })
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ unavailability: data });
}