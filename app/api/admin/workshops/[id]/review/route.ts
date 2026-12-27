import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { revalidateWorkshops } from "@/lib/cache/revalidatePublic";
import { createAdminClient } from "@/lib/supabase/admin";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(request: Request, ctx: Ctx) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const { id } = await ctx.params;
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Corps invalide" }, { status: 400 });
  }

  const action = (json as { action?: string }).action;
  const note = typeof (json as { note?: string }).note === "string" ? (json as { note: string }).note.trim() : null;

  if (action !== "publish" && action !== "reject") {
    return NextResponse.json({ error: "Action inconnue (publish | reject)" }, { status: 400 });
  }

  const db = createAdminClient();
  const { data: fallback, error: fbError } = await db
    .from("workshops")
    .update(
      action === "publish"
        ? { status: "published", published_at: new Date().toISOString(), admin_note: note }
        : { status: "rejected", admin_note: note },
    )
    .eq("id", id)
    .in("status", ["pending", "draft"])
    .select("*")
    .maybeSingle();

  if (fbError || !fallback) {
    return NextResponse.json({ error: fbError?.message ?? "Publication impossible" }, { status: 400 });
  }
  revalidateWorkshops();
  return NextResponse.json({ workshop: fallback });
}