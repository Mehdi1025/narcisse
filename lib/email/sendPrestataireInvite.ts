import "server-only";
import { sendTransactionalEmail, type SendResult } from "@/lib/email/send";

export async function sendPrestataireInviteEmail(input: {
  to: string;
  confirmUrl: string;
  displayName: string;
}): Promise<SendResult> {
  const subject = "Invitation — espace prestataire Narcisse";
  const text = `Bonjour ${input.displayName},

Vous êtes invitée à rejoindre l'espace prestataire Narcisse. Définissez votre mot de passe via ce lien (valide une courte durée) :

${input.confirmUrl}

— L'équipe Narcisse`;

  const html = `<p>Bonjour ${input.displayName},</p>
<p>Vous êtes invitée à rejoindre l'espace prestataire Narcisse.</p>
<p><a href="${input.confirmUrl}">Définir mon mot de passe</a></p>
<p>— L'équipe Narcisse</p>`;

  return sendTransactionalEmail({ to: input.to, subject, html, text });
}

export async function sendPrestataireRecoveryEmail(input: {
  to: string;
  confirmUrl: string;
}): Promise<SendResult> {
  const subject = "Réinitialisation d'accès — Narcisse";
  const text = `Bonjour,

Utilisez ce lien pour choisir un nouveau mot de passe :

${input.confirmUrl}

Si vous n'êtes pas à l'origine de cette demande, ignorez ce message.

— L'équipe Narcisse`;

  const html = `<p>Utilisez <a href="${input.confirmUrl}">ce lien</a> pour choisir un nouveau mot de passe.</p>`;

  return sendTransactionalEmail({ to: input.to, subject, html, text });
}