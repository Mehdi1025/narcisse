import { NextResponse } from "next/server";
import { sendSalonCancellationEmail } from "@/lib/email/sendSalonCancellation";
import { mapSalonRpcError } from "@/lib/salon/mapSalonRpcError";
import { fmtDay, fmtTime } from "@/lib/app/rules";
import { enforceRateLimit } from "@/lib/rateLimit/check";
import { createAdminClient } from "@/lib/supabase/admin";

type Ctx = { params: Promise<{ token: string }> };

export async function POST(request: Request, ctx: Ctx) {
  const limited = await enforceRateLimit("salon-cancel-token", 6, request);
  if (limited) return NextResponse.json({ error: limited }, { status: 429 });

  const { token } = await ctx.params;
  const db = createAdminClient();
  const { data, error } = await db.rpc("cancel_salon_reservation_by_management_token", { p_token: token });
  if (error) {
    const mapped = mapSalonRpcError(error);
    return NextResponse.json({ error: mapped.message }, { status: mapped.status });
  }

  const row = data as { id?: string; cancelled_worker_id?: string | null; start_at?: string } | null;
  if (row?.id) {
    const when =
      row.start_at != null ? `${fmtDay(row.start_at)} à ${fmtTime(row.start_at)}` : "rendez-vous";
    await db.from("notifications").insert({
      recipient: "admin",
      body: `Annulation en ligne — ${when}.`,
    });
    if (row.cancelled_worker_id) {
      await db.from("notifications").insert({
        recipient: "admin",
        recipient_worker_id: row.cancelled_worker_id,
        body: `Un rendez-vous (${when}) a été annulé en ligne par la cliente.`,
      });
    }
    try {
      await sendSalonCancellationEmail(row.id);
    } catch (e) {
      console.error("salon_cancellation_email", e instanceof Error ? e.message : e);
    }
  }

  return NextResponse.json({ result: data });
}