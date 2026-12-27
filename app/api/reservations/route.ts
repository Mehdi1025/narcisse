import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { requirePrestataire } from "@/lib/auth/requirePrestataire";
import { sendSalonConfirmationEmail } from "@/lib/email/sendSalonConfirmation";
import { maskClientForPrestataire } from "@/lib/salon/maskClientForPrestataire";
import { mapSalonRpcError } from "@/lib/salon/mapSalonRpcError";
import { createAdminClient } from "@/lib/supabase/admin";
import type { SalonClientTableRow, SalonReservationTableRow } from "@/lib/supabase/database.types";
import type { WorkerId } from "@/lib/app/types";

async function listReservations(opts: {
  from: string | null;
  to: string | null;
  workerId: string | null;
  prestataireView: boolean;
}) {
  const db = createAdminClient();
  let q = db.from("reservations").select("*").order("start_at", { ascending: true });
  if (opts.from) q = q.gte("start_at", opts.from);
  if (opts.to) q = q.lte("start_at", opts.to);
  if (opts.workerId) q = q.eq("worker_id", opts.workerId);
  const { data, error } = await q;
  if (error) throw new Error(error.message);

  const rows = (data ?? []) as SalonReservationTableRow[];
  if (rows.length === 0) return [];

  const clientIds = [...new Set(rows.map((r) => r.client_id))];
  const { data: clients } = await db.from("clients").select("id, name, phone, email").in("id", clientIds);
  const map = new Map(((clients ?? []) as SalonClientTableRow[]).map((c) => [c.id, c]));

  return rows.map((r) => {
    const c = map.get(r.client_id);
    if (!c) return { ...r, clients: null };
    if (opts.prestataireView) {
      const masked = maskClientForPrestataire(c.name, c.phone);
      return { ...r, clients: masked };
    }
    return {
      ...r,
      clients: { name: c.name, phone: c.phone, email: c.email },
    };
  });
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");

  const admin = await requireAdmin();
  if (!("error" in admin)) {
    try {
      const reservations = await listReservations({ from, to, workerId: null, prestataireView: false });
      return NextResponse.json({ reservations });
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : "Erreur" }, { status: 500 });
    }
  }

  const emp = await requirePrestataire();
  if ("error" in emp) return emp.error;

  try {
    const reservations = await listReservations({
      from,
      to,
      workerId: emp.workerId,
      prestataireView: true,
    });
    return NextResponse.json({ reservations });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Erreur" }, { status: 500 });
  }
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

  if (error) {
    const mapped = mapSalonRpcError(error);
    return NextResponse.json({ error: mapped.message }, { status: mapped.status });
  }
  const row = data as { id?: string; preference_unavailable?: boolean; status?: string } | null;
  if (row?.id) {
    try {
      await sendSalonConfirmationEmail(row.id);
    } catch {
      /* ignore */
    }
  }
  return NextResponse.json({
    reservation: data,
    preferenceUnavailable: Boolean(row?.preference_unavailable),
    status: row?.status,
  });
}