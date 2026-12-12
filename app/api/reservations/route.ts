import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { requireEmployee } from "@/lib/auth/requireEmployee";
import { sendSalonConfirmationEmail } from "@/lib/email/sendSalonConfirmation";
import { createAdminClient } from "@/lib/supabase/admin";
import type { WorkerId } from "@/lib/app/types";

const RESERVATION_SELECT = "*, clients(name, phone, email), services(id, name, pole, duration_minutes)";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");

  const admin = await requireAdmin();
  if (!("error" in admin)) {
    let q = admin.supabase.from("reservations").select(RESERVATION_SELECT).order("start_at", { ascending: true });
    if (from) q = q.gte("start_at", from);
    if (to) q = q.lte("start_at", to);
    const { data, error } = await q;
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ reservations: data });
  }

  const emp = await requireEmployee();
  if ("error" in emp) return emp.error;

  let q = emp.supabase.from("reservations").select(RESERVATION_SELECT).order("start_at", { ascending: true });
  if (from) q = q.gte("start_at", from);
  if (to) q = q.lte("start_at", to);
  const { data, error } = await q;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ reservations: data });
}

type PostBody = {
  clientName?: string;
  phone?: string;
  email?: string;
  serviceId?: string;
  startAt?: string;
  preference?: WorkerId | null;
};

export async function POST(request: Request) {
  const admin = await requireAdmin();
  if ("error" in admin) return admin.error;

  let json: PostBody;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Corps invalide" }, { status: 400 });
  }

  const clientName = json.clientName?.trim();
  const phone = json.phone?.trim();
  const email = json.email?.trim().toLowerCase();
  const serviceId = json.serviceId?.trim();
  const startAt = json.startAt?.trim();
  const preference = json.preference ?? null;

  if (!clientName || !phone || !email || !serviceId || !startAt) {
    return NextResponse.json({ error: "Champs obligatoires manquants" }, { status: 400 });
  }

  const db = createAdminClient();
  const { data, error } = await db.rpc("create_salon_reservation", {
    p_client_name: clientName,
    p_client_phone: phone,
    p_client_email: email,
    p_service_id: serviceId,
    p_start_at: new Date(startAt).toISOString(),
    p_preference: preference,
    p_source: "comptoir",
  });

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  const row = data as { id?: string } | null;
  if (row?.id) {
    try {
      await sendSalonConfirmationEmail(row.id);
    } catch {
      /* ignore */
    }
  }
  return NextResponse.json({ reservation: data });
}