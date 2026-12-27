import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { createAdminClient } from "@/lib/supabase/admin";

const POLES = new Set(["mentale", "physique", "sociale"]);

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, ctx: Ctx) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const { id } = await ctx.params;
  let json: Record<string, unknown>;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Corps invalide" }, { status: 400 });
  }

  const patch: Partial<import("@/lib/supabase/database.types").SalonServiceTableRow> = {};
  if (typeof json.name === "string" && json.name.trim()) patch.name = json.name.trim();
  if (typeof json.pole === "string" && POLES.has(json.pole)) patch.pole = json.pole;
  if ("duration_minutes" in json) {
    const n = Number(json.duration_minutes);
    if (!Number.isFinite(n) || n < 15) return NextResponse.json({ error: "Durée invalide" }, { status: 400 });
    patch.duration_minutes = Math.round(n);
  }
  if ("price_cents" in json) {
    if (json.price_cents === null || json.price_cents === "") patch.price_cents = null;
    else {
      const n = Number(json.price_cents);
      if (!Number.isFinite(n) || n < 0) return NextResponse.json({ error: "Tarif invalide" }, { status: 400 });
      patch.price_cents = Math.round(n);
    }
  }
  if ("active" in json) patch.active = Boolean(json.active);
  if ("bookable_online" in json) patch.bookable_online = Boolean(json.bookable_online);
  if (typeof json.description === "string") patch.description = json.description.trim();
  if ("sort_order" in json) {
    const n = Number(json.sort_order);
    if (!Number.isFinite(n)) return NextResponse.json({ error: "Ordre invalide" }, { status: 400 });
    patch.sort_order = Math.round(n);
  }

  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ error: "Aucun champ à mettre à jour" }, { status: 400 });
  }

  const db = createAdminClient();
  const { data, error } = await db.from("services").update(patch).eq("id", id).select().maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ error: "Prestation introuvable" }, { status: 404 });
  return NextResponse.json({ service: data });
}