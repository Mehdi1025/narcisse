import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { loadClientExport } from "@/lib/clients/clientProfile";
import { createAdminClient } from "@/lib/supabase/admin";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_request: Request, ctx: Ctx) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const { id } = await ctx.params;
  try {
    const db = createAdminClient();
    const payload = await loadClientExport(db, id);
    if (!payload) return NextResponse.json({ error: "Cliente introuvable" }, { status: 404 });
    return NextResponse.json(payload);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Erreur" }, { status: 500 });
  }
}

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

  const patch: Partial<import("@/lib/supabase/database.types").SalonClientTableRow> = {};
  if (typeof json.name === "string" && json.name.trim().length >= 2) patch.name = json.name.trim();
  if (typeof json.phone === "string" && json.phone.trim().length >= 6) patch.phone = json.phone.trim();
  if ("email" in json) {
    if (json.email === null || json.email === "") patch.email = null;
    else if (typeof json.email === "string" && json.email.includes("@")) patch.email = json.email.trim().toLowerCase();
    else return NextResponse.json({ error: "E-mail invalide" }, { status: 400 });
  }
  if (typeof json.notes === "string") patch.notes = json.notes.trim();
  if ("marketing_consent" in json) patch.marketing_consent = Boolean(json.marketing_consent);

  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ error: "Aucun champ" }, { status: 400 });
  }

  const db = createAdminClient();
  const { data, error } = await db.from("clients").update(patch).eq("id", id).select().maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ error: "Cliente introuvable" }, { status: 404 });
  return NextResponse.json({ client: data });
}