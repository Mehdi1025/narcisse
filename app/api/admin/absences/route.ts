import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { createAdminClient } from "@/lib/supabase/admin";
import type { UnavailabilityStatus } from "@/lib/supabase/database.types";

function parseUnavailabilityStatus(raw: string | null | undefined): UnavailabilityStatus | undefined {
  if (!raw) return undefined;
  if (raw === "en_attente" || raw === "validee" || raw === "refusee") return raw;
  return undefined;
}

export async function GET(request: Request) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const url = new URL(request.url);
  const status = parseUnavailabilityStatus(url.searchParams.get("status")?.trim());

  const db = createAdminClient();
  let q = db.from("unavailabilities").select("*").order("start_at", { ascending: false });
  if (status) q = q.eq("status", status);
  const { data, error } = await q;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ unavailabilities: data ?? [] });
}