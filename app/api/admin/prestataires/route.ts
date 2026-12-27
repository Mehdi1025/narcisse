import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { mapWorker, type DbWorker } from "@/lib/salon/mapDbToAppState";
import { createAdminClient } from "@/lib/supabase/admin";

const inviteSchema = z.object({
  email: z.string().email(),
  first_name: z.string().min(1).max(80),
  last_name: z.string().max(80).optional().default(""),
  work_days: z.array(z.number().int().min(1).max(6)).optional(),
  hours_start: z.number().optional(),
  hours_end: z.number().optional(),
  service_ids: z.array(z.string().min(1)).optional(),
  bookable_online: z.boolean().optional(),
});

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
  const username = email.split("@")[0] ?? email;

  const db = createAdminClient();

  const { data: worker, error: workerErr } = await db
    .from("workers")
    .insert({
      name: displayName,
      first_name: first,
      last_name: last,
      initials: initials || "P",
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

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") ?? "";
  const redirectTo = siteUrl
    ? `${siteUrl}/auth/confirm?next=${encodeURIComponent("/compte/mot-de-passe")}`
    : undefined;

  const { data: invited, error: inviteErr } = await db.auth.admin.inviteUserByEmail(email, {
    data: { username, display_name: displayName },
    ...(redirectTo ? { redirectTo } : {}),
  });

  if (inviteErr || !invited.user) {
    await db.from("workers").delete().eq("id", worker.id);
    return NextResponse.json({ error: inviteErr?.message ?? "Invitation impossible" }, { status: 400 });
  }

  const { error: profileErr } = await db.from("profiles").upsert({
    id: invited.user.id,
    role: "employee",
    worker_id: worker.id,
    username,
    display_name: displayName,
  });

  if (profileErr) {
    await db.from("workers").delete().eq("id", worker.id);
    await db.auth.admin.deleteUser(invited.user.id);
    return NextResponse.json({ error: profileErr.message }, { status: 400 });
  }

  return NextResponse.json(
    { worker: mapWorker(worker as DbWorker), profileId: invited.user.id, email },
    { status: 201 },
  );
}