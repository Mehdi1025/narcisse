import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { requireEmployee } from "@/lib/auth/requireEmployee";
import { sendSalonConfirmationEmail } from "@/lib/email/sendSalonConfirmation";
import type { WorkerId } from "@/lib/app/types";

type Ctx = { params: Promise<{ id: string }> };

const EMPLOYEE_STATUSES = new Set(["en_cours", "terminee", "absence", "confirmee"]);

export async function PATCH(request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  let json: { status?: string; assignWorkerId?: WorkerId; note?: string };
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Corps invalide" }, { status: 400 });
  }

  const admin = await requireAdmin();
  if (!("error" in admin)) {
    if (json.assignWorkerId) {
      const { data, error } = await admin.supabase.rpc("assign_salon_reservation", {
        p_reservation_id: id,
        p_worker_id: json.assignWorkerId,
      });
      if (error) return NextResponse.json({ error: error.message }, { status: 400 });
      try {
        await sendSalonConfirmationEmail(id);
      } catch {
        /* ignore */
      }
      return NextResponse.json({ reservation: data });
    }

    if (!json.status) return NextResponse.json({ error: "status ou assignWorkerId requis" }, { status: 400 });

    const patch: { status: string; worker_id?: null; note?: string | null } = { status: json.status };
    if (json.status === "annulee" || json.status === "a_affecter") patch.worker_id = null;
    if (json.note !== undefined) patch.note = json.note?.trim() || null;

    const { data, error } = await admin.supabase.from("reservations").update(patch).eq("id", id).select("*").single();
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ reservation: data });
  }

  const emp = await requireEmployee();
  if ("error" in emp) return emp.error;
  if (!json.status || !EMPLOYEE_STATUSES.has(json.status)) {
    return NextResponse.json({ error: "Statut non autorisé" }, { status: 400 });
  }

  const { data, error } = await emp.supabase
    .from("reservations")
    .update({ status: json.status })
    .eq("id", id)
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ reservation: data });
}