import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { sendPrestataireRecovery } from "@/lib/prestataire/inviteAuth";
import { createAdminClient } from "@/lib/supabase/admin";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(_request: Request, ctx: Ctx) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const { id } = await ctx.params;
  const db = createAdminClient();

  const { data: worker } = await db.from("workers").select("id, email").eq("id", id).maybeSingle();
  if (!worker) return NextResponse.json({ error: "Prestataire introuvable" }, { status: 404 });

  const { data: profile } = await db
    .from("profiles")
    .select("username")
    .eq("worker_id", id)
    .eq("role", "employee")
    .maybeSingle();

  if (!profile) return NextResponse.json({ error: "Aucun compte lié" }, { status: 400 });

  const email = (worker.email ?? profile.username).trim().toLowerCase();
  const out = await sendPrestataireRecovery(db, email);
  if (!out.sent) return NextResponse.json({ error: out.error ?? "Envoi impossible" }, { status: 400 });

  return NextResponse.json({ ok: true });
}