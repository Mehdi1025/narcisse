import type { PostgrestError } from "@supabase/supabase-js";

const MAP: Record<string, string> = {
  TAUX_MANQUANT: "Renseignez la part reversée (%) sur la fiche prestataire.",
  RELEVE_FIGE: "Ce relevé est validé ou payé : il ne peut plus être régénéré.",
  RELEVE_INTROUVABLE: "Relevé introuvable.",
  RELEVE_NON_VALIDE: "Validez le relevé avant de le marquer payé.",
  RELEVE_DEJA_PAYE: "Ce relevé est déjà payé.",
  DEPENSE_DEJA_CREEE: "La dépense de commission existe déjà.",
};

export function mapStatementRpcError(error: PostgrestError | { message?: string }): string {
  const msg = error.message ?? "";
  for (const [code, text] of Object.entries(MAP)) {
    if (msg.includes(code)) return text;
  }
  return "Opération impossible sur le relevé.";
}