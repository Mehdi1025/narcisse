import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/requireAdmin";

const BOUTIQUE_SKILL = "Boutique";

export async function GET() {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const { data, error } = await auth.supabase
    .from("workers")
    .select("id, name, skills")
    .order("id");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const workers = (data ?? []).map((w) => ({
    id: w.id,
    name: w.name,
    boutique: Array.isArray(w.skills) && w.skills.includes(BOUTIQUE_SKILL),
  }));

  return NextResponse.json({ workers });
}

export async function PATCH(request: Request) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Corps invalide" }, { status: 400 });
  }

  const body = json as { id?: string; boutique?: boolean };
  const id = typeof body.id === "string" ? body.id.trim() : "";
  if (!id) return NextResponse.json({ error: "Identifiant requis" }, { status: 400 });
  if (typeof body.boutique !== "boolean") {
    return NextResponse.json({ error: "Indiquez si l'accès boutique est activé" }, { status: 400 });
  }

  const { data: worker, error: loadErr } = await auth.supabase
    .from("workers")
    .select("id, skills")
    .eq("id", id)
    .maybeSingle();
  if (loadErr) return NextResponse.json({ error: loadErr.message }, { status: 500 });
  if (!worker) return NextResponse.json({ error: "Travailleuse introuvable" }, { status: 404 });

  const skills = Array.isArray(worker.skills) ? [...worker.skills] : [];
  const has = skills.includes(BOUTIQUE_SKILL);
  let next = skills;
  if (body.boutique && !has) next = [...skills, BOUTIQUE_SKILL];
  if (!body.boutique && has) next = skills.filter((s) => s !== BOUTIQUE_SKILL);

  const { data: updated, error } = await auth.supabase
    .from("workers")
    .update({ skills: next })
    .eq("id", id)
    .select("id, name, skills")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  return NextResponse.json({
    worker: {
      id: updated.id,
      name: updated.name,
      boutique: next.includes(BOUTIQUE_SKILL),
    },
  });
}