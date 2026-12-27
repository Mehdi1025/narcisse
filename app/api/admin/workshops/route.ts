import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { createAdminClient } from "@/lib/supabase/admin";

const createSchema = z.object({
  title: z.string().min(3).max(200),
  description: z.string().max(8000).optional().default(""),
  starts_at: z.string().datetime({ offset: true }),
  ends_at: z.string().datetime({ offset: true }),
  capacity: z.number().int().min(1).max(200),
  location: z.string().max(200).optional().default("Narcisse"),
  proposed_by: z.string().min(1).optional().nullable(),
  status: z.enum(["draft", "pending", "published"]).optional().default("pending"),
});

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Corps invalide" }, { status: 400 });
  }

  const parsed = createSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Données invalides" }, { status: 400 });
  }

  const body = parsed.data;
  if (new Date(body.ends_at) <= new Date(body.starts_at)) {
    return NextResponse.json({ error: "La fin doit être après le début" }, { status: 400 });
  }

  const db = createAdminClient();

  if (body.proposed_by) {
    const { data: w } = await db.from("workers").select("id").eq("id", body.proposed_by).maybeSingle();
    if (!w) return NextResponse.json({ error: "Intervenante inconnue" }, { status: 400 });
  }

  const status = body.status;
  const published_at = status === "published" ? new Date().toISOString() : null;

  const { data, error } = await db
    .from("workshops")
    .insert({
      title: body.title.trim(),
      description: body.description?.trim() ?? "",
      starts_at: body.starts_at,
      ends_at: body.ends_at,
      capacity: body.capacity,
      location: body.location?.trim() || "Narcisse",
      proposed_by: body.proposed_by ?? null,
      status,
      published_at,
      price_cents: 0,
    })
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ workshop: data }, { status: 201 });
}