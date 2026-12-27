import { escapeHtml } from "@/lib/email/escapeHtml";
import { LEGAL, legalLinks } from "@/content/legal";
import { salonCancellationShort } from "@/lib/salon/cancellationNotice";
import { siteOrigin } from "@/lib/shop/config";

export type SalonConfirmationEmailInput = {
  full_name: string;
  service_name: string;
  starts_at: string;
  ends_at: string;
  worker_name: string | null;
  status: string;
  management_token?: string | null;
};

function formatWhen(starts_at: string, ends_at: string): string {
  const start = new Date(starts_at);
  const end = new Date(ends_at);
  const date = start.toLocaleString("fr-FR", { dateStyle: "full", timeStyle: "short" });
  const endTime = end.toLocaleTimeString("fr-FR", { timeStyle: "short" });
  return `${date} — fin vers ${endTime}`;
}

export function buildSalonConfirmationEmail(
  input: SalonConfirmationEmailInput,
): { subject: string; html: string; text: string } {
  const origin = siteOrigin().replace(/\/$/, "");
  const when = formatWhen(input.starts_at, input.ends_at);
  const pending = input.status === "a_affecter";

  const cancel = salonCancellationShort();
  const managePage = input.management_token
    ? `${origin}/reserver/gerer/${encodeURIComponent(input.management_token)}`
    : null;
  const cancelPage = managePage ?? `${origin}/reserver/annuler`;
  const headline = pending ? "Demande de rendez-vous enregistrée" : "Rendez-vous confirmé";
  const assignLine = pending
    ? "Nous vous confirmerons l'horaire et la praticienne très prochainement."
    : input.worker_name
      ? `Avec <strong>${escapeHtml(input.worker_name)}</strong>.`
      : "";

  const html = `<!DOCTYPE html><html lang="fr"><body style="margin:0;background:#f7f4ef;font-family:Arial,sans-serif;color:#2e3b57;">
<table width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:24px auto;background:#fff;border:1px solid #e8e4df;border-radius:16px;">
<tr><td style="padding:28px 24px;">
<p style="margin:0;font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:#9e3a4a;">${escapeHtml(LEGAL.nomCommercial)}</p>
<h1 style="margin:16px 0;font-family:Georgia,serif;font-size:24px;">${headline}</h1>
<p style="font-size:14px;line-height:1.55;">Bonjour ${escapeHtml(input.full_name)},</p>
<p style="font-size:14px;line-height:1.55;"><strong>${escapeHtml(input.service_name)}</strong><br/>
<strong>Date :</strong> ${escapeHtml(when)}<br/>${assignLine}</p>
<p style="margin:16px 0 0;font-size:13px;line-height:1.55;color:#5a6270;">${escapeHtml(cancel)}</p>
<p style="margin:12px 0 0;font-size:13px;line-height:1.55;"><a href="${cancelPage}">${managePage ? "Gérer ou annuler ce rendez-vous" : "Modifier ou annuler un rendez-vous"}</a></p>
<p style="margin:16px 0 0;font-size:12px;color:#5a6270;"><a href="${origin}${legalLinks.privacy}">Politique de confidentialité</a></p>
</td></tr></table></body></html>`;

  const text = `${LEGAL.nomCommercial} — ${headline}

Bonjour ${input.full_name},

${input.service_name}
${when}
${pending ? "En attente de confirmation de l'équipe." : input.worker_name ? `Avec ${input.worker_name}` : ""}

${cancel}

${cancelPage}`;

  const subject = pending
    ? `Rendez-vous en attente — ${input.service_name}`
    : `Rendez-vous confirmé — ${input.service_name}`;

  return { subject, html, text };
}