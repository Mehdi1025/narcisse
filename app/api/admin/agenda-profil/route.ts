import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { isQuarterHour } from "@/lib/prestataire/validation";
import { createAdminClient } from "@/lib/supabase/admin";

const patchSchema = z
  .object({
    enabled: z.boolean(),
    first_name: z.string().min(1).max(80).optional(),
    service_ids: z.array(z.string().min(1)).optional(),
    work_days: z.array(z.number().int().min(1).max(6)).optional(),
    hours_start: z.number().optional(),
    hours_end: z.number().optional(),
    email: z.string().email().optional().nullable(),
    phone: z.string().max(40).optional().nullable(),
    color: z.string().max(32).optional().nullable(),
  })
  .refine((o) => o.hours_start === undefined || isQuarterHour(o.hours_start), { message: "Heure de début par pas de 15 min" })
  .refine((o) => o.hours_end === undefined || isQuarterHour(o.hours_end), { message: "Heure de fin par pas de 15 min" });

export async function GET() {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const db = createAdminClient();
  const { data: profile } = await db.from("profiles").select("worker_id").eq("id", auth.user.id).single();
  if (!profile?.worker_id) return NextResponse.json({ enabled: false, worker: null });

  const { data: worker } = await db.from("workers").select("*").eq("id", profile.worker_id).maybeSingle();
  return NextResponse.json({ enabled: Boolean(worker?.active), worker });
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
  const { data: profile } = await db.from("profiles").select("worker_id, display_name").eq("id", auth.user.id).single();

  if (!body.enabled) {
    if (profile?.worker_id) {
      await db.from("profiles").update({ worker_id: null }).eq("id", auth.user.id);
    }
    return NextResponse.json({ enabled: false, worker: null });
  }

  const first = body.first_name?.trim() ?? profile?.display_name?.split(" ")[0] ?? "Admin";
  const name = profile?.display_name ?? first;

  if (profile?.worker_id) {
    const { data: worker, error } = await db
      .from("workers")
      .update({
        first_name: first,
        name,
        service_ids: body.service_ids,
        work_days: body.work_days,
        hours_start: body.hours_start,
        hours_end: body.hours_end,
        email: body.email ?? null,
        phone: body.phone ?? null,
        color: body.color ?? null,
        active: true,
      })
      .eq("id", profile.worker_id)
      .select("*")
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ enabled: true, worker });
  }

  const initials = first[0]?.toUpperCase() ?? "A";
  const { data: worker, error } = await db
    .from("workers")
    .insert({
      name,
      first_name: first,
      last_name: "",
      initials,
      work_days: body.work_days ?? [1, 2, 3, 4, 5, 6],
      hours_start: body.hours_start ?? 9,
      hours_end: body.hours_end ?? 18,
      service_ids: body.service_ids ?? [],
      skills: [],
      active: true,
      bookable_online: false,
      email: body.email ?? null,
      phone: body.phone ?? null,
      color: body.color ?? null,
    })
    .select("*")
    .single();

  if (error || !worker) return NextResponse.json({ error: error?.message ?? "Création impossible" }, { status: 400 });

  await db.from("profiles").update({ worker_id: worker.id }).eq("id", auth.user.id);
  return NextResponse.json({ enabled: true, worker });
}