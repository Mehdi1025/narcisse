import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { sendPrestataireInvite } from "@/lib/prestataire/inviteAuth";
import { isQuarterHour } from "@/lib/prestataire/validation";
import { mapWorker, type DbWorker } from "@/lib/salon/mapDbToAppState";
import { createAdminClient } from "@/lib/supabase/admin";

const inviteSchema = z
  .object({
    email: z.string().email(),
    first_name: z.string().min(1).max(80),
    last_name: z.string().max(80).optional().default(""),
    phone: z.string().max(40).optional(),
    color: z.string().max(32).optional(),
    work_days: z.array(z.number().int().min(1).max(6)).optional(),
    hours_start: z.number().optional(),
    hours_end: z.number().optional(),
    service_ids: z.array(z.string().min(1)).optional(),
    bookable_online: z.boolean().optional(),
  })
  .refine((o) => o.hours_start === undefined || isQuarterHour(o.hours_start), { message: "Heure de début par pas de 15 min" })
  .refine((o) => o.hours_end === undefined || isQuarterHour(o.hours_end), { message: "Heure de fin par pas de 15 min" });

export async function GET() {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const db = createAdminClient();
  const { data: workers, error } = await db.from("workers").select("*").order("first_name");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const { data: profiles } = await db.from("profiles").select("id, worker_id, username, display_name, role").eq("role", "employee");

  const byWorker = new Map((profiles ?? []).map((p) => [p.worker_id, p]));

  const prestataires = (workers ?? []).map((w) => ({
    worker: mapWorker(w as DbWorker),
    raw: w,
    profile: byWorker.get(w.id) ?? null,
  }));

  return NextResponse.json({ prestataires });
}

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Corps invalide" }, { status: 400 });
  }

  const parsed = inviteSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Données invalides" }, { status: 400 });
  }

  const body = parsed.data;
  const email = body.email.trim().toLowerCase();
  const first = body.first_name.trim();
  const last = (body.last_name ?? "").trim();
  const displayName = [first, last].filter(Boolean).join(" ");
  const initials = (first[0] ?? "?").toUpperCase() + (last[0] ?? "").toUpperCase();
  const username = email;

  const db = createAdminClient();

  const { data: worker, error: workerErr } = await db
    .from("workers")
    .insert({
      name: displayName,
      first_name: first,
      last_name: last,
      initials: initials || "P",
      email,
      phone: body.phone?.trim() || null,
      color: body.color?.trim() || null,
      work_days: body.work_days ?? [1, 2, 3, 4, 5, 6],
      hours_start: body.hours_start ?? 9,
      hours_end: body.hours_end ?? 18,
      service_ids: body.service_ids ?? [],
      skills: [],
      active: true,
      bookable_online: body.bookable_online ?? true,
    })
    .select("*")
    .single();

  if (workerErr || !worker) {
    return NextResponse.json({ error: workerErr?.message ?? "Création prestataire impossible" }, { status: 400 });
  }

  const invited = await sendPrestataireInvite(db, { email, displayName });

  if (!invited.sent || !invited.userId) {
    await db.from("workers").delete().eq("id", worker.id);
    if (invited.userId) {
      await db.auth.admin.deleteUser(invited.userId);
    }
    return NextResponse.json({ error: invited.error ?? "Invitation impossible" }, { status: 400 });
  }

  const { error: profileErr } = await db.from("profiles").upsert({
    id: invited.userId,
    role: "employee",
    worker_id: worker.id,
    username,
    display_name: displayName,
  });

  if (profileErr) {
    await db.from("workers").delete().eq("id", worker.id);
    await db.auth.admin.deleteUser(invited.userId);
    return NextResponse.json({ error: profileErr.message }, { status: 400 });
  }

  return NextResponse.json(
    { worker: mapWorker(worker as DbWorker), profileId: invited.userId, email },
    { status: 201 },
  );
}