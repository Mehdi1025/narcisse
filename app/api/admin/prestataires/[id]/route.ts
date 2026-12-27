import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { mapWorker, type DbWorker } from "@/lib/salon/mapDbToAppState";
import { createAdminClient } from "@/lib/supabase/admin";

type Ctx = { params: Promise<{ id: string }> };

const patchSchema = z
  .object({
    first_name: z.string().min(1).max(80).optional(),
    last_name: z.string().max(80).optional(),
    active: z.boolean().optional(),
    bookable_online: z.boolean().optional(),
    service_ids: z.array(z.string().min(1)).optional(),
    work_days: z.array(z.number().int().min(0).max(6)).optional(),
    hours_start: z.number().optional(),
    hours_end: z.number().optional(),
  })
  .refine((o) => Object.keys(o).length > 0, { message: "Aucune modification" })
  .refine((o) => !(o.work_days && o.work_days.includes(0)), { message: "Le salon est fermé le dimanche (0)." })
  .refine((o) => {
    if (o.hours_start === undefined || o.hours_end === undefined) return true;
    return o.hours_start < o.hours_end;
  }, { message: "L'heure de fin doit être après le début." });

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

  const parsed = patchSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Données invalides" }, { status: 400 });
  }

  const body = parsed.data;
  const db = createAdminClient();

  const { data: worker, error: loadErr } = await db.from("workers").select("*").eq("id", id).maybeSingle();
  if (loadErr) return NextResponse.json({ error: loadErr.message }, { status: 500 });
  if (!worker) return NextResponse.json({ error: "Prestataire introuvable" }, { status: 404 });

  let futureAppointmentsCount: number | undefined;

  if (body.service_ids) {
    const { data: services } = await db.from("services").select("id");
    const valid = new Set((services ?? []).map((s) => s.id));
    for (const sid of body.service_ids) {
      if (!valid.has(sid)) return NextResponse.json({ error: `Prestation inconnue : ${sid}` }, { status: 400 });
    }
    const removed = (worker.service_ids ?? []).filter((sid: string) => !body.service_ids!.includes(sid));
    if (removed.length > 0) {
      const { count } = await db
        .from("reservations")
        .select("id", { count: "exact", head: true })
        .eq("worker_id", id)
        .eq("status", "confirmee")
        .gt("start_at", new Date().toISOString())
        .in("service_id", removed);
      futureAppointmentsCount = count ?? 0;
    }
  }

  const first = body.first_name?.trim() ?? worker.first_name;
  const last = body.last_name !== undefined ? body.last_name.trim() : worker.last_name;
  const name = [first, last].filter(Boolean).join(" ") || worker.name;

  const patch = {
    ...body,
    first_name: first,
    last_name: last,
    name,
  };

  const { data: updated, error } = await db.from("workers").update(patch).eq("id", id).select("*").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  return NextResponse.json({
    worker: mapWorker(updated as DbWorker),
    futureAppointmentsCount,
  });
}

export async function DELETE(_request: Request, ctx: Ctx) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const { id } = await ctx.params;
  const db = createAdminClient();

  const { data: updated, error } = await db
    .from("workers")
    .update({ active: false, bookable_online: false })
    .eq("id", id)
    .select("*")
    .maybeSingle();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  if (!updated) return NextResponse.json({ error: "Prestataire introuvable" }, { status: 404 });

  return NextResponse.json({ worker: mapWorker(updated as DbWorker) });
}