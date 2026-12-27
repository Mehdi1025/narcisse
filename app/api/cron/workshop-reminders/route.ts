import { NextResponse } from "next/server";
import { verifyCronRequest } from "@/lib/cron/verifyCronSecret";
import { runDocumentExpiryAlerts, runObligationReminders } from "@/lib/cron/runDailyAlerts";
import { runSalonReminders } from "@/lib/salon/runSalonReminders";
import { runWorkshopReminders } from "@/lib/workshops/runWorkshopReminders";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Planifié par Vercel (`vercel.json`). Même logique que `/api/cron/daily` (alias non planifié). */
export async function GET(request: Request) {
  if (!verifyCronRequest(request)) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  }

  const db = createAdminClient();
  const [workshops, salon, docs, obligations] = await Promise.all([
    runWorkshopReminders(),
    runSalonReminders(),
    runDocumentExpiryAlerts(db),
    runObligationReminders(db),
  ]);

  return NextResponse.json({ ok: true, workshops, salon, documentAlerts: docs, obligationAlerts: obligations });
}