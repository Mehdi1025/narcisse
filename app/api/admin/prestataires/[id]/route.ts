import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { deactivatePrestataire, reactivatePrestataire } from "@/lib/prestataire/lifecycle";
import { isQuarterHour } from "@/lib/prestataire/validation";
import { mapWorker, type DbWorker } from "@/lib/salon/mapDbToAppState";
import { createAdminClient } from "@/lib/supabase/admin";

type Ctx = { params: Promise<{ id: string }> };

const patchSchema = z
  .object({
    first_name: z.string().min(1).max(80).optional(),
    last_name: z.string().max(80).optional(),
    email: z.string().email().optional(),
    phone: z.string().max(40).optional().nullable(),
    color: z.string().max(32).optional().nullable(),
    active: z.boolean().optional(),
    bookable_online: z.boolean().optional(),
    service_ids: z.array(z.string().min(1)).optional(),
    work_days: z.array(z.number().int().min(0).max(6)).optional(),
    hours_start: z.number().optional(),
    hours_end: z.number().optional(),
    confirm_deactivation: z.boolean().optional(),
    commission_rate: z.number().min(0).max(100).nullable().optional(),
    service_rates: z
      .array(z.object({ service_id: z.string().min(1), rate: z.number().min(0).max(100) }))
      .optional(),
  })
  .refine((o) => Object.keys(o).length > 0, { message: "Aucune modification" })
  .refine((o) => !(o.work_days && o.work_days.includes(0)), { message: "Le salon est fermé le dimanche (0)." })
  .refine((o) => {
    if (o.hours_start === undefined || o.hours_end === undefined) return true;
    return o.hours_start < o.hours_end;
  }, { message: "L'heure de fin doit être après le début." })
  .refine((o) => o.hours_start === undefined || isQuarterHour(o.hours_start), { message: "Heure de début par pas de 15 min" })
  .refine((o) => o.hours_end === undefined || isQuarterHour(o.hours_end), { message: "Heure de fin par pas de 15 min" });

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

  if (body.active === false) {
    if (!body.confirm_deactivation) {
      return NextResponse.json({ error: "Confirmation requise (confirm_deactivation)" }, { status: 400 });
    }
    const { impacted } = await deactivatePrestataire(db, id);
    return NextResponse.json({ worker: mapWorker(worker as DbWorker), impactedReservations: impacted });
  }

  if (body.active === true && !worker.active) {
    await reactivatePrestataire(db, id);
  }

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

  const { active: _a, confirm_deactivation: _c, service_rates, ...rest } = body;
  const first = rest.first_name?.trim() ?? worker.first_name;
  const last = rest.last_name !== undefined ? rest.last_name.trim() : worker.last_name;
  const name = [first, last].filter(Boolean).join(" ") || worker.name;

  const patch = {
    ...rest,
    first_name: first,
    last_name: last,
    name,
    ...(body.active === true ? { active: true, deactivated_at: null } : {}),
  };

  const { data: updated, error } = await db.from("workers").update(patch).eq("id", id).select("*").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  if (service_rates !== undefined) {
    await db.from("worker_service_rates").delete().eq("worker_id", id);
    if (service_rates.length > 0) {
      const { error: rateErr } = await db.from("worker_service_rates").insert(
        service_rates.map((r) => ({ worker_id: id, service_id: r.service_id, rate: r.rate })),
      );
      if (rateErr) return NextResponse.json({ error: "Taux par prestation invalides" }, { status: 400 });
    }
  }

  return NextResponse.json({
    worker: mapWorker(updated as DbWorker),
    futureAppointmentsCount,
  });
}

export async function DELETE(request: Request, ctx: Ctx) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const { id } = await ctx.params;
  let confirm = false;
  try {
    const json = await request.json();
    confirm = Boolean((json as { confirm_deactivation?: boolean }).confirm_deactivation);
  } catch {
    confirm = false;
  }
  if (!confirm) {
    return NextResponse.json({ error: "Confirmation requise (confirm_deactivation)" }, { status: 400 });
  }

  const db = createAdminClient();
  const { data: worker } = await db.from("workers").select("*").eq("id", id).maybeSingle();
  if (!worker) return NextResponse.json({ error: "Prestataire introuvable" }, { status: 404 });

  const { impacted } = await deactivatePrestataire(db, id);
  const { data: updated } = await db.from("workers").select("*").eq("id", id).single();

  return NextResponse.json({
    worker: mapWorker((updated ?? worker) as DbWorker),
    impactedReservations: impacted,
  });
}