import { NextResponse } from "next/server";
import { verifyCronRequest } from "@/lib/cron/verifyCronSecret";
import { runWorkshopReminders } from "@/lib/workshops/runWorkshopReminders";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  if (!verifyCronRequest(request)) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  }

  const result = await runWorkshopReminders();
  return NextResponse.json({ ok: true, ...result });
}