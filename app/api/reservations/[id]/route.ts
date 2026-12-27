import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { requirePrestataire } from "@/lib/auth/requirePrestataire";
import { sendSalonCancellationEmail } from "@/lib/email/sendSalonCancellation";
import { sendSalonConfirmationEmail } from "@/lib/email/sendSalonConfirmation";
import { reservationPatchSchema } from "@/lib/admin/schemas/finance";
import { mapSalonRpcError } from "@/lib/salon/mapSalonRpcError";
import type { WorkerId } from "@/lib/app/types";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Corps invalide" }, { status: 400 });
  }
  const parsed = reservationPatchSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides" }, { status: 400 });
  const json = parsed.data;

  const admin = await requireAdmin();
  if (!("error" in admin)) {
    if (json.assignWorkerId) {
      const { data, error } = await admin.supabase.rpc("assign_salon_reservation", {
        p_reservation_id: id,
        p_worker_id: json.assignWorkerId,
      });
      if (error) {
        const mapped = mapSalonRpcError(error);
        return NextResponse.json({ error: mapped.message }, { status: mapped.status });
      }
      try {
        await sendSalonConfirmationEmail(id);
      } catch {
        /* ignore */
      }
      return NextResponse.json({ reservation: data });
    }

    if (!json.status) return NextResponse.json({ error: "status ou assignWorkerId requis" }, { status: 400 });

    const { data, error } = await admin.supabase.rpc("transition_salon_reservation", {
      p_id: id,
      p_status: json.status,
      p_note: json.note ?? null,
      p_amount_cents: json.amount_cents ?? null,
      p_payment_method: json.payment_method ?? null,
    });
    if (error) {
      const mapped = mapSalonRpcError(error);
      return NextResponse.json({ error: mapped.message }, { status: mapped.status });
    }

    if (json.status === "annulee") {
      try {
        await sendSalonCancellationEmail(id);
      } catch (e) {
        console.error("salon_cancellation_email", e instanceof Error ? e.message : e);
      }
    }

    return NextResponse.json({ reservation: data });
  }

  const emp = await requirePrestataire();
  if ("error" in emp) return emp.error;
  if (!json.status) return NextResponse.json({ error: "Statut requis" }, { status: 400 });

  const { data, error } = await emp.supabase.rpc("transition_salon_reservation", {
    p_id: id,
    p_status: json.status,
    p_note: json.note ?? null,
    p_amount_cents: json.amount_cents ?? null,
    p_payment_method: json.payment_method ?? null,
  });
  if (error) {
    const mapped = mapSalonRpcError(error);
    return NextResponse.json({ error: mapped.message }, { status: mapped.status });
  }

  return NextResponse.json({ reservation: data });
}