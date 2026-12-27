import { HORIZON_DAYS, MIN_LEAD_MIN, SLOT_STEP_MIN } from "@/lib/salon/constants";
import { parisParts } from "@/lib/time/paris";

/** Filtre d'affichage — le SQL reste la source de vérité à la réservation. */
export function isSalonSlotStartEligible(startUtc: Date, now = new Date()): boolean {
  const leadMs = MIN_LEAD_MIN * 60_000;
  if (startUtc.getTime() <= now.getTime() + leadMs) return false;

  const horizonEnd = now.getTime() + HORIZON_DAYS * 86400_000;
  if (startUtc.getTime() > horizonEnd) return false;

  const { minute } = parisParts(startUtc);
  if (minute % SLOT_STEP_MIN !== 0) return false;

  return true;
}