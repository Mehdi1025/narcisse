import { NextResponse } from "next/server";
import { computeSalonSlots } from "@/lib/salon/computeSlots";
import { loadSalonContext } from "@/lib/salon/loadSalonContext";
import { parisDayBoundsUtc } from "@/lib/time/paris";
import type { WorkerId } from "@/lib/app/types";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const serviceId = url.searchParams.get("serviceId")?.trim();
  const date = url.searchParams.get("date")?.trim();
  const pref = url.searchParams.get("preference")?.trim() as WorkerId | undefined;

  if (!serviceId || !date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return NextResponse.json({ error: "serviceId et date (YYYY-MM-DD) requis" }, { status: 400 });
  }
  const { from, to } = parisDayBoundsUtc(date);
  const { state, slotConfig } = await loadSalonContext({ from: from.toISOString(), to: to.toISOString() });
  if (pref && !state.workers.some((w) => w.id === pref)) {
    return NextResponse.json({ error: "preference invalide" }, { status: 400 });
  }
  const slots = computeSalonSlots(state, serviceId, date, pref ?? null, slotConfig);

  return NextResponse.json({ slots });
}