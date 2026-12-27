import { NextResponse } from "next/server";
import { servicePatchSchema } from "@/lib/admin/schemas/settings";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { createAdminClient } from "@/lib/supabase/admin";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, ctx: Ctx) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const { id } = await ctx.params;
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Corps invalide" }, { status: 400 });
  }
  const parsed = servicePatchSchema.safeParse(json);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides" }, { status: 400 });

  const patch: Partial<import("@/lib/supabase/database.types").SalonServiceTableRow> = { ...parsed.data };
  if (parsed.data.name) patch.name = parsed.data.name.trim();
  if (parsed.data.description !== undefined) patch.description = parsed.data.description.trim();

  const db = createAdminClient();
  const { data, error } = await db.from("services").update(patch).eq("id", id).select().maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ error: "Prestation introuvable" }, { status: 404 });
  return NextResponse.json({ service: data });
}