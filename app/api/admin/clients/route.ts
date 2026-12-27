import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET(request: Request) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const q = new URL(request.url).searchParams.get("q")?.trim().toLowerCase() ?? "";

  const db = createAdminClient();
  let query = db
    .from("clients")
    .select("id, name, phone, email, marketing_consent, anonymized_at, created_at, updated_at")
    .order("updated_at", { ascending: false })
    .limit(80);

  if (q.length >= 2) {
    query = query.or(`name.ilike.%${q}%,phone.ilike.%${q}%,email.ilike.%${q}%`);
  }

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ clients: data ?? [] });
}