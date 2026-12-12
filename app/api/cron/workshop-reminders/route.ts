import { NextResponse } from "next/server";
import { verifyCronRequest } from "@/lib/cron/verifyCronSecret";
import { runSalonReminders } from "@/lib/salon/runSalonReminders";
import { runWorkshopReminders } from "@/lib/workshops/runWorkshopReminders";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  if (!verifyCronRequest(request)) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  }

  const [workshops, salon] = await Promise.all([runWorkshopReminders(), runSalonReminders()]);
  return NextResponse.json({ ok: true, workshops, salon });
}