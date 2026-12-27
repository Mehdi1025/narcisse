import { fmtDay, fmtTime } from "@/lib/app/rules";

/** Message de confirmation après réservation en ligne confirmée. */
export function formatSalonBookingSuccess(workerFirstName: string | null, startAtIso: string): string {
  const prenom = workerFirstName?.trim() || "notre équipe";
  const date = fmtDay(startAtIso);
  const heure = fmtTime(startAtIso);
  return `Votre rendez-vous est confirmé avec ${prenom} le ${date} à ${heure} (heure de Paris).`;
}