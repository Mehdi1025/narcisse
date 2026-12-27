import { escapeHtml } from "@/lib/email/escapeHtml";
import { LEGAL } from "@/content/legal";

export type SalonCancellationEmailInput = {
  full_name: string;
  service_name: string;
  starts_at: string;
};

function formatWhenParis(starts_at: string): string {
  const start = new Date(starts_at);
  return start.toLocaleString("fr-FR", {
    dateStyle: "full",
    timeStyle: "short",
    timeZone: "Europe/Paris",
  });
}

export function buildSalonCancellationEmail(
  input: SalonCancellationEmailInput,
): { subject: string; html: string; text: string } {
  const when = formatWhenParis(input.starts_at);
  const subject = `Annulation de votre rendez-vous — ${LEGAL.nomCommercial}`;

  const html = `<!DOCTYPE html><html lang="fr"><body style="margin:0;background:#f7f4ef;font-family:Arial,sans-serif;color:#2e3b57;">
<table width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:24px auto;background:#fff;border:1px solid #e8e4df;border-radius:16px;">
<tr><td style="padding:28px 24px;">
<p style="margin:0;font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:#9e3a4a;">${escapeHtml(LEGAL.nomCommercial)}</p>
<h1 style="margin:16px 0;font-family:Georgia,serif;font-size:24px;">Rendez-vous annulé</h1>
<p style="font-size:14px;line-height:1.55;">Bonjour ${escapeHtml(input.full_name)},</p>
<p style="font-size:14px;line-height:1.55;">Votre rendez-vous pour <strong>${escapeHtml(input.service_name)}</strong> prévu le <strong>${escapeHtml(when)}</strong> (heure de Paris) est annulé.</p>
<p style="margin:16px 0 0;font-size:13px;line-height:1.55;color:#5a6270;">Pour reprendre rendez-vous, visitez notre site ou contactez-nous : ${escapeHtml(LEGAL.exploitant?.telephone ?? "")}</p>
</td></tr></table></body></html>`;

  const text = `${subject}

Bonjour ${input.full_name},

Votre rendez-vous pour ${input.service_name} prévu le ${when} (heure de Paris) est annulé.

${LEGAL.nomCommercial}`;

  return { subject, html, text };
}