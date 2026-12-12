import { NextResponse } from "next/server";
import { computeSalonSlots } from "@/lib/salon/computeSlots";
import { loadSalonContext } from "@/lib/salon/loadSalonContext";
import type { WorkerId } from "@/lib/app/types";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const serviceId = url.searchParams.get("serviceId")?.trim();
  const date = url.searchParams.get("date")?.trim();
  const pref = url.searchParams.get("preference")?.trim() as WorkerId | undefined;

  if (!serviceId || !date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return NextResponse.json({ error: "serviceId et date (YYYY-MM-DD) requis" }, { status: 400 });
  }
  if (pref && pref !== "lina" && pref !== "t2") {
    return NextResponse.json({ error: "preference invalide" }, { status: 400 });
  }

  const day = new Date(`${date}T12:00:00`);
  const from = new Date(day);
  from.setHours(0, 0, 0, 0);
  const to = new Date(day);
  to.setHours(23, 59, 59, 999);

  const { state } = await loadSalonContext({ from: from.toISOString(), to: to.toISOString() });
  const slots = computeSalonSlots(state, serviceId, date, pref ?? null);

  return NextResponse.json({ slots });
}