import { NextResponse } from "next/server";
import { categoryQuerySchema, recurringChargeCreateSchema } from "@/lib/admin/schemas/expenses";
import { adminDbErrorMessage } from "@/lib/api/adminDbError";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET(request: Request) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const url = new URL(request.url);
  const activeOnly = url.searchParams.get("active") !== "0";
  const category = categoryQuerySchema.safeParse(url.searchParams.get("category") ?? undefined);

  const db = createAdminClient();
  let q = db.from("recurring_charges").select("*").order("created_at", { ascending: false });
  if (activeOnly) q = q.eq("active", true);
  if (category.success && category.data) q = q.eq("category", category.data);

  const { data, error } = await q;
  if (error) return NextResponse.json({ error: adminDbErrorMessage() }, { status: 500 });
  return NextResponse.json({ charges: data ?? [] });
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
  const parsed = recurringChargeCreateSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides" }, { status: 400 });

  const db = createAdminClient();
  const { data, error } = await db
    .from("recurring_charges")
    .insert({
      ...parsed.data,
      end_date: parsed.data.end_date ?? null,
      active: parsed.data.active ?? true,
    })
    .select()
    .single();
  if (error) return NextResponse.json({ error: adminDbErrorMessage() }, { status: 500 });
  return NextResponse.json({ charge: data });
}