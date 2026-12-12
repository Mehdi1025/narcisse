import { NextResponse } from "next/server";
import type { WorkshopRegistrationTableRow } from "@/lib/supabase/database.types";
import {
  buildWorkshopRegistrationsCsv,
  workshopRegistrationsCsvFilename,
} from "@/lib/workshops/exportRegistrationsCsv";
import { requireWorkshopRegistrationsAccess } from "@/lib/workshops/requireWorkshopRegistrationsAccess";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const access = await requireWorkshopRegistrationsAccess(id);
  if ("error" in access) return access.error;

  const { data: workshop, error: wErr } = await access.supabase
    .from("workshops")
    .select("title, starts_at")
    .eq("id", id)
    .single();
  if (wErr || !workshop) {
    return NextResponse.json({ error: wErr?.message ?? "Atelier introuvable" }, { status: 404 });
  }

  const { data, error } = await access.supabase
    .from("workshop_registrations")
    .select("*")
    .eq("workshop_id", id)
    .order("created_at", { ascending: true });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const csv = buildWorkshopRegistrationsCsv(workshop.title, (data ?? []) as WorkshopRegistrationTableRow[]);
  const filename = workshopRegistrationsCsvFilename(workshop.title, workshop.starts_at);

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}