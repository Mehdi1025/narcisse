import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { mapWorker, type DbWorker } from "@/lib/salon/mapDbToAppState";
import { createAdminClient } from "@/lib/supabase/admin";

const BOUTIQUE_SKILL = "Boutique";

const patchSchema = z
  .object({
    id: z.enum(["lina", "t2"]),
    boutique: z.boolean().optional(),
    service_ids: z.array(z.string().min(1)).optional(),
    work_days: z.array(z.number().int().min(0).max(6)).optional(),
    hours_start: z.number().optional(),
    hours_end: z.number().optional(),
  })
  .refine(
    (o) =>
      o.boutique !== undefined ||
      o.service_ids !== undefined ||
      o.work_days !== undefined ||
      o.hours_start !== undefined ||
      o.hours_end !== undefined,
    { message: "Aucune modification" },
  )
  .refine(
    (o) => {
      if (o.work_days && o.work_days.includes(0)) return false;
      return true;
    },
    { message: "Le salon est fermé le dimanche (0)." },
  )
  .refine(
    (o) => {
      if (o.hours_start === undefined || o.hours_end === undefined) return true;
      return o.hours_start < o.hours_end;
    },
    { message: "L'heure de fin doit être après le début." },
  );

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

  const parsed = patchSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Données invalides" }, { status: 400 });
  }

  const body = parsed.data;
  const db = createAdminClient();

  const { data: worker, error: loadErr } = await auth.supabase
    .from("workers")
    .select("*")
    .eq("id", body.id)
    .maybeSingle();
  if (loadErr) return NextResponse.json({ error: loadErr.message }, { status: 500 });
  if (!worker) return NextResponse.json({ error: "Travailleuse introuvable" }, { status: 404 });

  let futureAppointmentsCount: number | undefined;

  if (body.service_ids) {
    const { data: services } = await db.from("services").select("id");
    const valid = new Set((services ?? []).map((s) => s.id));
    for (const sid of body.service_ids) {
      if (!valid.has(sid)) return NextResponse.json({ error: `Prestation inconnue : ${sid}` }, { status: 400 });
    }
    const removed = (worker.service_ids ?? []).filter((id: string) => !body.service_ids!.includes(id));
    if (removed.length > 0) {
      const { count } = await db
        .from("reservations")
        .select("id", { count: "exact", head: true })
        .eq("worker_id", body.id)
        .eq("status", "confirmee")
        .gt("start_at", new Date().toISOString())
        .in("service_id", removed);
      futureAppointmentsCount = count ?? 0;
    }
  }

  const skills = Array.isArray(worker.skills) ? [...worker.skills] : [];
  let nextSkills = skills;
  if (typeof body.boutique === "boolean") {
    const has = skills.includes(BOUTIQUE_SKILL);
    if (body.boutique && !has) nextSkills = [...skills, BOUTIQUE_SKILL];
    if (!body.boutique && has) nextSkills = skills.filter((s) => s !== BOUTIQUE_SKILL);
  }

  const patch: Partial<DbWorker> = {};
  if (body.service_ids) patch.service_ids = body.service_ids;
  if (body.work_days) patch.work_days = body.work_days;
  if (body.hours_start !== undefined) patch.hours_start = body.hours_start;
  if (body.hours_end !== undefined) patch.hours_end = body.hours_end;
  if (typeof body.boutique === "boolean") patch.skills = nextSkills;

  const { data: updated, error } = await auth.supabase
    .from("workers")
    .update(patch)
    .eq("id", body.id)
    .select("*")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  return NextResponse.json({
    worker: mapWorker(updated as DbWorker),
    futureAppointmentsCount,
    boutique: nextSkills.includes(BOUTIQUE_SKILL),
  });
}