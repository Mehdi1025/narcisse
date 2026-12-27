import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { createAdminClient } from "@/lib/supabase/admin";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, ctx: Ctx) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const { id } = await ctx.params;
  let json: { approve?: boolean };
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Corps invalide" }, { status: 400 });
  }
  if (typeof json.approve !== "boolean") {
    return NextResponse.json({ error: "Indiquez approve: true ou false" }, { status: 400 });
  }

  const db = createAdminClient();
  const { data: row } = await db.from("unavailabilities").select("*").eq("id", id).single();
  if (!row) return NextResponse.json({ error: "Indisponibilité introuvable" }, { status: 404 });
  if (row.status !== "en_attente") {
    return NextResponse.json({ error: "Cette demande a déjà été traitée" }, { status: 400 });
  }

  const status = json.approve ? "validee" : "refusee";
  const { error: upErr } = await db.from("unavailabilities").update({ status }).eq("id", id);
  if (upErr) return NextResponse.json({ error: upErr.message }, { status: 400 });

  let impacted: { id: string }[] = [];
  if (json.approve) {
    const { data: touched } = await db
      .from("reservations")
      .select("id")
      .eq("worker_id", row.worker_id)
      .eq("status", "confirmee")
      .lt("start_at", row.end_at)
      .gt("end_at", row.start_at);

    const ids = (touched ?? []).map((r) => r.id);
    if (ids.length > 0) {
      await db.from("reservations").update({ status: "a_affecter", worker_id: null }).in("id", ids);
      for (const rid of ids) {
        await db.from("notifications").insert({
          recipient: "admin",
          body: `Rendez-vous ${rid} remis en file d'affectation (absence validée).`,
        });
      }
      impacted = ids.map((i) => ({ id: i }));
    }
  }

  return NextResponse.json({
    unavailability: { ...row, status },
    impacted,
    impactedReservationIds: impacted.map((x) => x.id),
  });
}