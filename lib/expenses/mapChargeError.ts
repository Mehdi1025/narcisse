import type { PostgrestError } from "@supabase/supabase-js";

const MAP: Record<string, string> = {
  CHARGE_INTROUVABLE: "Charge fixe introuvable.",
  CHARGE_INACTIVE: "Cette charge fixe est inactive.",
  CHARGE_DEJA_POINTEE: "Cette charge est déjà pointée pour ce mois.",
  MOIS_HORS_ECHEANCE: "Ce mois ne correspond pas à l'échéance de la charge.",
  MOIS_AVANT_DEBUT: "Mois antérieur au début de la charge.",
  MOIS_APRES_FIN: "Mois postérieur à la fin de la charge.",
  DONNEES_INVALIDES: "Données invalides.",
};

export function mapChargeRpcError(error: PostgrestError | { message?: string }): string {
  const msg = error.message ?? "";
  for (const [code, text] of Object.entries(MAP)) {
    if (msg.includes(code)) return text;
  }
  return "Opération impossible sur la charge fixe.";
}