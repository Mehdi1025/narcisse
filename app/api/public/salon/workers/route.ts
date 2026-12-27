import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET() {
  const db = createAdminClient();
  const { data, error } = await db
    .from("workers")
    .select("id, first_name")
    .eq("active", true)
    .eq("bookable_online", true)
    .order("first_name");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const workers = (data ?? []).map((w) => ({ id: w.id, first_name: w.first_name }));
  return NextResponse.json({ workers });
}