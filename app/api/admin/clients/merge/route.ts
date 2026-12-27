import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { mapMergeClientsError } from "@/lib/clients/mapMergeError";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  let json: { sourceId?: string; intoId?: string };
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Corps invalide" }, { status: 400 });
  }

  const sourceId = json.sourceId?.trim();
  const intoId = json.intoId?.trim();
  if (!sourceId || !intoId) {
    return NextResponse.json({ error: "sourceId et intoId requis" }, { status: 400 });
  }

  const db = createAdminClient();
  const { error } = await db.rpc("merge_clients", { p_source: sourceId, p_into: intoId });
  if (error) return NextResponse.json({ error: mapMergeClientsError(error) }, { status: 400 });
  return NextResponse.json({ ok: true, intoId });
}