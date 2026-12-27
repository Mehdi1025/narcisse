import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { clientHasUpcomingCommitments } from "@/lib/clients/anonymizeGuards";
import { createAdminClient } from "@/lib/supabase/admin";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(_request: Request, ctx: Ctx) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const { id } = await ctx.params;
  const db = createAdminClient();
  const { data: client, error: loadErr } = await db.from("clients").select("*").eq("id", id).maybeSingle();
  if (loadErr) return NextResponse.json({ error: loadErr.message }, { status: 500 });
  if (!client) return NextResponse.json({ error: "Cliente introuvable" }, { status: 404 });
  if (client.anonymized_at) return NextResponse.json({ error: "Déjà anonymisée" }, { status: 400 });

  const guard = await clientHasUpcomingCommitments(db, id, client.email);
  if (guard.blocked) {
    return NextResponse.json({ error: guard.reason ?? "Anonymisation refusée" }, { status: 409 });
  }

  const { data, error } = await db
    .from("clients")
    .update({
      name: "Cliente anonymisée",
      phone: "—",
      email: null,
      notes: "",
      marketing_consent: false,
      anonymized_at: new Date().toISOString(),
    })
    .eq("id", id)
    .select()
    .maybeSingle();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ client: data });
}