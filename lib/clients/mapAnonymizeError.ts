const MESSAGES: Record<string, string> = {
  CLIENT_INTROUVABLE: "Cliente introuvable.",
  DEJA_ANONYMISEE: "Cette fiche est déjà anonymisée.",
  ANONYMISATION_RDV_A_VENIR: "Anonymisation impossible : rendez-vous à venir.",
  ANONYMISATION_ATELIER_A_VENIR: "Anonymisation impossible : inscription atelier à venir sur cet e-mail.",
};

export function mapAnonymizeError(error: { message?: string }): string {
  const msg = error.message?.trim() ?? "";
  for (const code of Object.keys(MESSAGES)) {
    if (msg === code || msg.includes(code)) return MESSAGES[code]!;
  }
  return "Anonymisation impossible.";
}