import { NextResponse } from "next/server";
import { requireWorkshopRegistrationsAccess } from "@/lib/workshops/requireWorkshopRegistrationsAccess";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const access = await requireWorkshopRegistrationsAccess(id);
  if ("error" in access) return access.error;

  const { data, error } = await access.supabase
    .from("workshop_registrations")
    .select("*")
    .eq("workshop_id", id)
    .order("created_at", { ascending: true });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ registrations: data });
}