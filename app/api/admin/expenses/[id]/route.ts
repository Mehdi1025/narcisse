import { NextResponse } from "next/server";
import { expensePatchSchema } from "@/lib/admin/schemas/expenses";
import { adminDbErrorMessage } from "@/lib/api/adminDbError";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { createAdminClient } from "@/lib/supabase/admin";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, ctx: Ctx) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;
  const { id } = await ctx.params;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Corps invalide" }, { status: 400 });
  }
  const parsed = expensePatchSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides" }, { status: 400 });

  const db = createAdminClient();
  const { data, error } = await db.from("expenses").update(parsed.data).eq("id", id).select().maybeSingle();
  if (error) return NextResponse.json({ error: adminDbErrorMessage() }, { status: 500 });
  if (!data) return NextResponse.json({ error: "Dépense introuvable" }, { status: 404 });
  return NextResponse.json({ expense: data });
}

export async function DELETE(request: Request, ctx: Ctx) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;
  const { id } = await ctx.params;

  const db = createAdminClient();
  const { error } = await db.from("expenses").delete().eq("id", id);
  if (error) return NextResponse.json({ error: adminDbErrorMessage() }, { status: 500 });
  return NextResponse.json({ ok: true });
}