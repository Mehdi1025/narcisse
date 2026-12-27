import { NextResponse } from "next/server";
import { mapAnonymizeError } from "@/lib/clients/mapAnonymizeError";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { createAdminClient } from "@/lib/supabase/admin";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(_request: Request, ctx: Ctx) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const { id } = await ctx.params;
  const db = createAdminClient();
  const { error } = await db.rpc("anonymize_client", { p_client_id: id });
  if (error) {
    const msg = mapAnonymizeError(error);
    const status = msg.includes("à venir") || msg.includes("déjà") ? 409 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
  const { data: client } = await db.from("clients").select("*").eq("id", id).maybeSingle();
  return NextResponse.json({ client });
}