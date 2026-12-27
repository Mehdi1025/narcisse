import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { resendPrestataireAccess } from "@/lib/prestataire/inviteAuth";
import { createAdminClient } from "@/lib/supabase/admin";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(_request: Request, ctx: Ctx) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const { id } = await ctx.params;
  const db = createAdminClient();

  const { data: worker } = await db.from("workers").select("id, first_name, last_name, email").eq("id", id).maybeSingle();
  if (!worker) return NextResponse.json({ error: "Prestataire introuvable" }, { status: 404 });

  const { data: profile } = await db
    .from("profiles")
    .select("id, username")
    .eq("worker_id", id)
    .eq("role", "employee")
    .maybeSingle();

  if (!profile) return NextResponse.json({ error: "Aucun compte lié" }, { status: 400 });

  const email = (worker.email ?? profile.username).trim().toLowerCase();
  const displayName = [worker.first_name, worker.last_name].filter(Boolean).join(" ") || email;

  const out = await resendPrestataireAccess(db, profile.id, email, displayName);
  if (!out.sent) return NextResponse.json({ error: out.error ?? "Envoi impossible" }, { status: 400 });

  return NextResponse.json({ ok: true });
}