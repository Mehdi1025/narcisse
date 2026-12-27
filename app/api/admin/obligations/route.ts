import { NextResponse } from "next/server";
import { z } from "zod";
import { adminDbErrorMessage } from "@/lib/api/adminDbError";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { createAdminClient } from "@/lib/supabase/admin";

const createSchema = z.object({
  label: z.string().min(1).max(200),
  category: z.enum(["fiscal", "social", "assurance", "bail", "hygiene", "autre"]),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  recurrence: z.enum(["aucune", "mensuelle", "trimestrielle", "annuelle"]).optional(),
  remind_days_before: z.number().int().min(0).max(90).optional(),
  note: z.string().max(2000).optional(),
});

export async function GET() {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const db = createAdminClient();
  const { data, error } = await db
    .from("obligations")
    .select("*")
    .is("done_at", null)
    .order("due_date", { ascending: true });
  if (error) return NextResponse.json({ error: adminDbErrorMessage() }, { status: 500 });
  return NextResponse.json({ obligations: data ?? [] });
}

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Corps invalide" }, { status: 400 });
  }
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides" }, { status: 400 });

  const db = createAdminClient();
  const { data, error } = await db
    .from("obligations")
    .insert({
      label: parsed.data.label.trim(),
      category: parsed.data.category,
      due_date: parsed.data.due_date,
      recurrence: parsed.data.recurrence ?? "aucune",
      remind_days_before: parsed.data.remind_days_before ?? 7,
      note: parsed.data.note?.trim() ?? "",
    })
    .select()
    .single();
  if (error) return NextResponse.json({ error: adminDbErrorMessage() }, { status: 500 });
  return NextResponse.json({ obligation: data });
}