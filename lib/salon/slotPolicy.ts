import { HORIZON_DAYS, MIN_LEAD_MIN, SLOT_STEP_MIN } from "@/lib/salon/constants";
import { parisParts, parisWallToUtc } from "@/lib/time/paris";

/** Créneau de début UTC réservable (miroir des règles SQL en ligne). */
export function isSalonStartSlotBookable(startUtc: Date, now = new Date()): boolean {
  const leadMs = MIN_LEAD_MIN * 60_000;
  if (startUtc.getTime() <= now.getTime() + leadMs) return false;

  const nowParis = parisParts(now);
  const max = parisWallToUtc(nowParis.ymd, 0, 0);
  max.setUTCDate(max.getUTCDate() + HORIZON_DAYS);
  if (startUtc.getTime() > max.getTime()) return false;

  const { hour, minute } = parisParts(startUtc);
  const totalMin = hour * 60 + minute;
  if (totalMin % SLOT_STEP_MIN !== 0) return false;

  return true;
}