import { LEGAL } from "@/content/legal";
import { legalField } from "@/lib/legal/display";

export function salonCancellationShort(): string {
  return `Pour modifier ou annuler votre rendez-vous, contactez-nous dès que possible : ${legalField(LEGAL.exploitant.email)} · ${legalField(LEGAL.exploitant.telephone)}.`;
}