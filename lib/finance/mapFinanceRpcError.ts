import type { PostgrestError } from "@supabase/supabase-js";

const MAP: Record<string, string> = {
  AJUSTEMENT_DEPASSE_ENCAISSE: "L'ajustement dépasse le montant encaissé.",
  RESERVATION_INTROUVABLE: "Rendez-vous introuvable.",
  RESERVATION_NON_TERMINEE: "Ajustement réservé aux rendez-vous terminés.",
  MONTANT_AJUSTEMENT_INVALIDE: "Le montant doit être strictement négatif.",
  MOYEN_PAIEMENT_INVALIDE: "Moyen de paiement invalide.",
};

export function mapFinanceRpcError(error: PostgrestError | { message?: string }): string {
  const msg = error.message ?? "";
  for (const [code, text] of Object.entries(MAP)) {
    if (msg.includes(code)) return text;
  }
  return "Opération financière impossible.";
}