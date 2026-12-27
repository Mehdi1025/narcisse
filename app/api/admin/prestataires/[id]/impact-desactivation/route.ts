import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { listFutureConfirmedReservations } from "@/lib/prestataire/lifecycle";
import { createAdminClient } from "@/lib/supabase/admin";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_request: Request, ctx: Ctx) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const { id } = await ctx.params;
  const db = createAdminClient();

  const { data: worker } = await db.from("workers").select("id, first_name, last_name").eq("id", id).maybeSingle();
  if (!worker) return NextResponse.json({ error: "Prestataire introuvable" }, { status: 404 });

  const impacted = await listFutureConfirmedReservations(db, id);

  const clientIds = [...new Set(impacted.map((r) => r.client_id))];
  const { data: clients } = clientIds.length
    ? await db.from("clients").select("id, name").in("id", clientIds)
    : { data: [] };
  const names = new Map((clients ?? []).map((c) => [c.id, c.name]));

  return NextResponse.json({
    reservations: impacted.map((r) => ({
      id: r.id,
      start_at: r.start_at,
      end_at: r.end_at,
      service_id: r.service_id,
      client_name: names.get(r.client_id) ?? "—",
    })),
  });
}