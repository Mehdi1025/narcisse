import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

type Ctx = { params: Promise<{ token: string }> };

export async function GET(_request: Request, ctx: Ctx) {
  const { token } = await ctx.params;
  const db = createAdminClient();
  const { data, error } = await db.rpc("get_salon_reservation_by_management_token", { p_token: token });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ error: "Rendez-vous introuvable" }, { status: 404 });
  return NextResponse.json({ reservation: data });
}