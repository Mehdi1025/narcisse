import { escapeHtml } from "@/lib/email/escapeHtml";
import { LEGAL, legalLinks } from "@/content/legal";
import { salonCancellationShort } from "@/lib/salon/cancellationNotice";
import { siteOrigin } from "@/lib/shop/config";

export type SalonReminderEmailInput = {
  full_name: string;
  service_name: string;
  starts_at: string;
  ends_at: string;
  worker_name: string | null;
  location?: string;
};

function formatWhen(starts_at: string, ends_at: string): string {
  const start = new Date(starts_at);
  const end = new Date(ends_at);
  const date = start.toLocaleString("fr-FR", { dateStyle: "full", timeStyle: "short" });
  const endTime = end.toLocaleTimeString("fr-FR", { timeStyle: "short" });
  return `${date} — fin vers ${endTime}`;
}

export function buildSalonReminderEmail(
  input: SalonReminderEmailInput,
): { subject: string; html: string; text: string } {
  const origin = siteOrigin().replace(/\/$/, "");
  const when = formatWhen(input.starts_at, input.ends_at);
  const where = input.location ?? "Narcisse";
  const cancel = salonCancellationShort();

  const html = `<!DOCTYPE html><html lang="fr"><body style="margin:0;background:#f7f4ef;font-family:Arial,sans-serif;color:#2e3b57;">
<table width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:24px auto;background:#fff;border:1px solid #e8e4df;border-radius:16px;">
<tr><td style="padding:28px 24px;">
<p style="margin:0;font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:#9e3a4a;">${escapeHtml(LEGAL.nomCommercial)}</p>
<h1 style="margin:16px 0;font-family:Georgia,serif;font-size:24px;">Rappel — demain</h1>
<p style="font-size:14px;line-height:1.55;">Bonjour ${escapeHtml(input.full_name)}, nous vous attendons demain pour <strong>${escapeHtml(input.service_name)}</strong>${input.worker_name ? ` avec ${escapeHtml(input.worker_name)}` : ""}.</p>
<p style="margin:16px 0 0;font-size:14px;line-height:1.55;"><strong>Date :</strong> ${escapeHtml(when)}<br/><strong>Lieu :</strong> ${escapeHtml(where)}</p>
<p style="margin:16px 0 0;font-size:13px;line-height:1.55;color:#5a6270;">${escapeHtml(cancel)}</p>
<p style="margin:16px 0 0;font-size:12px;color:#5a6270;"><a href="${origin}${legalLinks.privacy}">Politique de confidentialité</a></p>
</td></tr></table></body></html>`;

  const text = `${LEGAL.nomCommercial} — Rappel rendez-vous demain

Bonjour ${input.full_name},

${input.service_name}
${when}
${where}
${input.worker_name ? `Avec ${input.worker_name}` : ""}

${cancel}`;

  const subject = `Rappel — ${input.service_name} demain`;

  return { subject, html, text };
}