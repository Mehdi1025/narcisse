import { NextResponse } from "next/server";
import { sendSalonConfirmationEmail } from "@/lib/email/sendSalonConfirmation";
import { mapSalonRpcError } from "@/lib/salon/mapSalonRpcError";
import { enforceRateLimit } from "@/lib/rateLimit/check";
import { createAdminClient } from "@/lib/supabase/admin";
import type { WorkerId } from "@/lib/app/types";

type Body = {
  full_name?: string;
  phone?: string;
  email?: string;
  serviceId?: string;
  startAt?: string;
  preference?: WorkerId | null;
};

export async function POST(request: Request) {
  const limited = await enforceRateLimit("salon-book", 8, request);
  if (limited) return NextResponse.json({ error: limited }, { status: 429 });

  let json: Body;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Corps invalide" }, { status: 400 });
  }

  const full_name = json.full_name?.trim();
  const phone = json.phone?.trim();
  const email = json.email?.trim().toLowerCase();
  const serviceId = json.serviceId?.trim();
  const startAt = json.startAt?.trim();
  const preference = json.preference ?? null;

  if (!full_name || !phone || !email || !serviceId || !startAt) {
    return NextResponse.json({ error: "Tous les champs sont obligatoires" }, { status: 400 });
  }
  if (Number.isNaN(Date.parse(startAt))) {
    return NextResponse.json({ error: "Créneau invalide" }, { status: 400 });
  }

  const db = createAdminClient();
  if (preference) {
    const { data: w } = await db
      .from("workers")
      .select("id")
      .eq("id", preference)
      .eq("active", true)
      .eq("bookable_online", true)
      .maybeSingle();
    if (!w) return NextResponse.json({ error: "Préférence invalide" }, { status: 400 });
  }
  const { data, error } = await db.rpc("create_salon_reservation", {
    p_client_name: full_name,
    p_client_phone: phone,
    p_client_email: email,
    p_service_id: serviceId,
    p_start_at: new Date(startAt).toISOString(),
    p_preference: preference,
    p_source: "en_ligne",
  });

  if (error) {
    const mapped = mapSalonRpcError(error);
    return NextResponse.json({ error: mapped.message }, { status: mapped.status });
  }

  const row = data as { id?: string; worker_id?: string | null; start_at?: string; management_token?: string } | null;
  if (row?.id) {
    try {
      await sendSalonConfirmationEmail(row.id, { managementToken: row.management_token ?? null });
    } catch (e) {
      console.error("salon_confirmation_email", e instanceof Error ? e.message : e);
    }
  }

  let workerFirstName: string | null = null;
  if (row?.worker_id) {
    const { data: w } = await db.from("workers").select("name").eq("id", row.worker_id).maybeSingle();
    workerFirstName = w?.name?.split(/\s+/)[0] ?? null;
  }

  return NextResponse.json({
    reservation: data,
    workerFirstName,
    startAt: row?.start_at ?? startAt,
  });
}