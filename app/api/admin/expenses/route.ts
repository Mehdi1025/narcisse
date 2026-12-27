import { NextResponse } from "next/server";
import { categoryQuerySchema, expenseCreateSchema, monthQuerySchema } from "@/lib/admin/schemas/expenses";
import { adminDbErrorMessage } from "@/lib/api/adminDbError";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { createAdminClient } from "@/lib/supabase/admin";

function monthBounds(ym: string) {
  const [y, m] = ym.split("-").map(Number);
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  return { from: `${ym}-01`, toExclusive: `${next}-01` };
}

export async function GET(request: Request) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const url = new URL(request.url);
  const month = monthQuerySchema.safeParse(url.searchParams.get("month") ?? "");
  const category = categoryQuerySchema.safeParse(url.searchParams.get("category") ?? undefined);

  const db = createAdminClient();
  let q = db.from("expenses").select("*").order("spent_on", { ascending: false }).order("created_at", { ascending: false });

  if (month.success) {
    const { from, toExclusive } = monthBounds(month.data);
    q = q.gte("spent_on", from).lt("spent_on", toExclusive);
  }
  if (category.success && category.data) q = q.eq("category", category.data);

  const { data, error } = await q;
  if (error) return NextResponse.json({ error: adminDbErrorMessage() }, { status: 500 });
  return NextResponse.json({ expenses: data ?? [] });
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
  const parsed = expenseCreateSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides" }, { status: 400 });

  const db = createAdminClient();
  const { data, error } = await db
    .from("expenses")
    .insert({
      ...parsed.data,
      supplier: parsed.data.supplier ?? "",
      note: parsed.data.note ?? "",
    })
    .select()
    .single();
  if (error) return NextResponse.json({ error: adminDbErrorMessage() }, { status: 500 });
  return NextResponse.json({ expense: data });
}