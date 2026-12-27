const MESSAGES: Record<string, string> = {
  FUSION_MEME_FICHE: "Impossible de fusionner une fiche avec elle-même.",
  FUSION_SOURCE_INTROUVABLE: "Fiche source introuvable.",
  FUSION_CIBLE_INTROUVABLE: "Fiche cible introuvable.",
  FUSION_EMAIL_DIFFERENT: "Les e-mails des deux fiches ne correspondent pas — fusion refusée.",
};

export function mapMergeClientsError(error: { message?: string }): string {
  const msg = error.message?.trim() ?? "";
  for (const code of Object.keys(MESSAGES)) {
    if (msg === code || msg.includes(code)) return MESSAGES[code]!;
  }
  if (msg.includes("doublons") || msg.includes("unique")) {
    return "Conflit d'e-mail : une autre fiche utilise déjà cette adresse.";
  }
  return "Fusion impossible. Vérifiez les deux fiches et réessayez.";
}