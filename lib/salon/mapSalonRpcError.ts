const MESSAGES: Record<string, { status: number; message: string }> = {
  CRENEAU_PASSE: { status: 400, message: "Ce créneau est déjà passé ou trop proche. Choisissez une autre heure." },
  CRENEAU_TROP_LOIN: { status: 400, message: "Les réservations en ligne sont limitées aux 90 prochains jours." },
  CRENEAU_INVALIDE: { status: 400, message: "L'heure choisie n'est pas un créneau valide (pas de 15 minutes)." },
  CRENEAU_INDISPONIBLE: { status: 409, message: "Ce créneau vient d'être pris — choisissez-en un autre." },
  HORS_OUVERTURE: { status: 400, message: "Le salon est fermé à cet horaire" },
  FERMETURE_SALON: { status: 400, message: "Le salon est fermé à cet horaire" },
  PRESTATION_INACTIVE: { status: 400, message: "Cette prestation n'est pas réservable en ligne" },
  PRESTATION_NON_RESERVABLE: { status: 400, message: "Cette prestation n'est pas réservable en ligne" },
  ANNULATION_TROP_TARD: {
    status: 400,
    message: "L'annulation en ligne n'est plus possible pour ce créneau. Contactez le salon.",
  },
  JETON_INVALIDE: { status: 404, message: "Lien de gestion invalide ou expiré." },
  RDV_TERMINE: { status: 400, message: "Ce rendez-vous ne peut plus être modifié en ligne." },
  ENCAISSEMENT_REQUIS: { status: 400, message: "Indiquez le montant encaissé pour clôturer le rendez-vous." },
  MOYEN_PAIEMENT_INVALIDE: {
    status: 400,
    message: "Moyen de paiement invalide (carte, espèces, autre, ou offert si montant 0 €).",
  },
};

const GENERIC = { status: 400, message: "Réservation impossible pour ce créneau. Réessayez ou contactez le salon." };

function isOverlapUnavailable(error: { message?: string; code?: string }): boolean {
  const msg = error.message?.trim() ?? "";
  const code = error.code?.trim() ?? "";
  if (code === "23P01") return true;
  if (msg.includes("reservations_no_overlap") || msg.includes("23P01")) return true;
  if (msg === "CRENEAU_INDISPONIBLE" || msg.includes("CRENEAU_INDISPONIBLE")) return true;
  return false;
}

/** Traduit un message d'exception RPC salon (détection par code métier uniquement). */
export function mapSalonRpcError(error: { message?: string; code?: string }): { status: number; message: string } {
  if (isOverlapUnavailable(error)) {
    return MESSAGES.CRENEAU_INDISPONIBLE!;
  }
  const msg = error.message?.trim() ?? "";
  for (const code of Object.keys(MESSAGES)) {
    if (msg === code || msg.includes(code)) return MESSAGES[code]!;
  }
  if (msg.includes("23P01") || msg.includes("reservations_no_overlap")) {
    return MESSAGES.CRENEAU_INDISPONIBLE!;
  }
  if (msg.includes("Nom invalide") || msg.includes("Téléphone") || msg.includes("E-mail")) {
    return { status: 400, message: msg };
  }
  return GENERIC;
}