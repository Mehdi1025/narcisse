import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET() {
  try {
    const db = createAdminClient();
    const { data, error } = await db
      .from("services")
      .select("id, name, pole, duration_minutes, price_cents, sort_order")
      .eq("active", true)
      .eq("bookable_online", true)
      .order("sort_order")
      .order("pole")
      .order("name");
    if (error) throw new Error(error.message);
    return NextResponse.json({
      services: (data ?? []).map((s) => ({
        id: s.id,
        name: s.name,
        pole: s.pole,
        duration_minutes: s.duration_minutes,
        price_cents: s.price_cents,
      })),
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Erreur" }, { status: 500 });
  }
}